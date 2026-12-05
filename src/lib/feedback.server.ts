import { isIP } from "node:net";
import nodemailer from "nodemailer";
import { z } from "zod";
import {
  FEEDBACK_CATEGORY_LABELS,
  type SubmitFeedbackResult,
  type ValidatedFeedbackInput,
  containsHeaderControlChars,
  submitFeedbackSchema,
} from "@/lib/feedback.types";

const DEFAULT_SMTP_HOST = "smtp.gmail.com";
const DEFAULT_SMTP_PORT = 465;
const SMTP_CONNECTION_TIMEOUT_MS = 5_000;
const SMTP_GREETING_TIMEOUT_MS = 5_000;
const SMTP_SOCKET_TIMEOUT_MS = 10_000;

const FEEDBACK_LOCAL_RATE_LIMIT_MAX_REQUESTS = 5;
const FEEDBACK_LOCAL_RATE_LIMIT_WINDOW_MS = 60_000;
const FALLBACK_RATE_LIMIT_MAX_ENTRIES = 500;
const MAX_RATE_LIMIT_IP_LENGTH = 64;

/**
 * Vercel Hobby provides a single Firewall custom rate-limit rule (`ask-groq`).
 * Reusing the existing rule ID with a `submitFeedback:` namespaced `rateLimitKey`
 * keeps feedback counters isolated from `askGroq:` AI Co-Pilot counters.
 */
const DEFAULT_SHARED_VERCEL_FIREWALL_RULE_ID = "ask-groq";
const VERCEL_FIREWALL_TIMEOUT_MS = 1_500;

export const FEEDBACK_RATE_LIMIT_ERROR_MESSAGE =
  "Too many feedback submissions. Please wait a moment and try again.";
export const FEEDBACK_UNAVAILABLE_ERROR_MESSAGE =
  "Unable to send feedback right now. Please try again later.";
export const FEEDBACK_DELIVERY_ERROR_MESSAGE =
  "Unable to send feedback right now. Please try again later.";

export type FeedbackSmtpConfig = {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  toEmail: string;
};

export type FeedbackMailPayload = {
  from: string;
  to: string;
  replyTo?: string;
  subject: string;
  text: string;
};

export type FeedbackRateLimiter = {
  limit: (options: { key: string }) => Promise<{ success: boolean }>;
};

export type InMemoryFeedbackRateLimiter = {
  limit: (key: string, nowMs?: number) => { success: boolean };
  size: () => number;
};

export type VercelCheckRateLimitFn = (
  rateLimitId: string,
  options?: {
    rateLimitKey?: string;
    request?: Request;
    timeout?: number;
  },
) => Promise<{
  rateLimited: boolean;
  error?: "not-found" | "blocked";
}>;

export type SendFeedbackMailFn = (
  payload: FeedbackMailPayload,
  config: FeedbackSmtpConfig,
) => Promise<void>;

export type SubmitFeedbackServerOptions = {
  smtpConfig?: FeedbackSmtpConfig | undefined;
  sendMailImpl?: SendFeedbackMailFn | undefined;
  request?: Request | undefined;
  rateLimiter?: FeedbackRateLimiter | undefined;
  fallbackRateLimiter?: InMemoryFeedbackRateLimiter | undefined;
  vercelCheckRateLimit?: VercelCheckRateLimitFn | undefined;
  vercelRateLimitId?: string | undefined;
  nowImpl?: (() => number) | undefined;
};

function parseEnvValue(rawFile: string, key: string): string | undefined {
  for (const rawLine of rawFile.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIndex = line.indexOf("=");
    if (eqIndex <= 0) continue;
    const name = line.slice(0, eqIndex).trim();
    if (name !== key) continue;
    let value = line.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  }
  return undefined;
}

async function resolveServerEnvValue(key: string): Promise<string | undefined> {
  const fromEnv = typeof process !== "undefined" ? process.env[key]?.trim() : undefined;
  if (fromEnv) return fromEnv;

  // In local Vite dev, non-VITE_ keys in .env.local are not auto-injected into process.env.
  // Skip disk lookup during Vitest so missing-setting tests remain isolated.
  if (typeof process === "undefined" || process.env["VITEST"] === "true") {
    return undefined;
  }

  try {
    const fs = await import("node:fs");
    const path = await import("node:path");
    const cwd = process.cwd();
    for (const filename of [".env.local", ".env"]) {
      const fullPath = path.join(cwd, filename);
      if (fs.existsSync(fullPath)) {
        const content = fs.readFileSync(fullPath, "utf8");
        const found = parseEnvValue(content, key);
        if (found) return found;
      }
    }
  } catch {
    // Ignore filesystem errors in restricted runtimes where node:fs is unavailable.
  }

  return undefined;
}

async function resolveSmtpConfig(): Promise<FeedbackSmtpConfig | null> {
  const [rawHost, rawPort, rawUser, rawPass, rawToEmail] = await Promise.all([
    resolveServerEnvValue("SMTP_HOST"),
    resolveServerEnvValue("SMTP_PORT"),
    resolveServerEnvValue("SMTP_USER"),
    resolveServerEnvValue("SMTP_PASS"),
    resolveServerEnvValue("FEEDBACK_TO_EMAIL"),
  ]);

  if (!rawUser || !rawPass) {
    return null;
  }

  const host = rawHost || DEFAULT_SMTP_HOST;
  if (containsHeaderControlChars(host) || containsHeaderControlChars(rawUser)) {
    return null;
  }

  const port = rawPort ? Number(rawPort) : DEFAULT_SMTP_PORT;
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    return null;
  }

  const toEmail = rawToEmail || rawUser;
  if (
    containsHeaderControlChars(toEmail) ||
    !z.string().email().safeParse(rawUser).success ||
    !z.string().email().safeParse(toEmail).success
  ) {
    return null;
  }

  return {
    host,
    port,
    secure: port === 465,
    user: rawUser,
    pass: rawPass,
    toEmail,
  };
}

export function sanitizeEmailHeader(value: string): string {
  return value.replace(/[\r\n\0]+/g, " ").trim();
}

export function buildFeedbackPlainTextBody(data: ValidatedFeedbackInput): string {
  const lines = [
    "New FinLit feedback submission",
    "",
    `Category: ${FEEDBACK_CATEGORY_LABELS[data.category]}`,
    `Name: ${data.name ?? "Not provided"}`,
    `Reply-To Email: ${data.email ?? "Not provided"}`,
    "",
    "Feedback:",
    data.message,
  ];
  return lines.join("\n");
}

export function createInMemoryFeedbackRateLimiter(options?: {
  maxRequests?: number;
  windowMs?: number;
  maxEntries?: number;
}): InMemoryFeedbackRateLimiter {
  const maxRequests = options?.maxRequests ?? FEEDBACK_LOCAL_RATE_LIMIT_MAX_REQUESTS;
  const windowMs = options?.windowMs ?? FEEDBACK_LOCAL_RATE_LIMIT_WINDOW_MS;
  const maxEntries = Math.max(1, options?.maxEntries ?? FALLBACK_RATE_LIMIT_MAX_ENTRIES);
  const buckets = new Map<string, { count: number; resetAt: number }>();

  const pruneExpired = (nowMs: number) => {
    for (const [entryKey, entry] of buckets) {
      if (entry.resetAt <= nowMs) {
        buckets.delete(entryKey);
      }
    }
  };

  return {
    limit(key: string, nowMs = Date.now()) {
      pruneExpired(nowMs);

      const existing = buckets.get(key);
      if (existing) {
        if (existing.count >= maxRequests) {
          return { success: false };
        }
        existing.count += 1;
        return { success: true };
      }

      while (buckets.size >= maxEntries) {
        const oldestKey = buckets.keys().next().value;
        if (oldestKey === undefined) break;
        buckets.delete(oldestKey);
      }

      buckets.set(key, { count: 1, resetAt: nowMs + windowMs });
      return { success: true };
    },
    size() {
      return buckets.size;
    },
  };
}

const defaultLocalFeedbackRateLimiter = createInMemoryFeedbackRateLimiter();

async function tryGetCurrentRequest(): Promise<Request | undefined> {
  try {
    const { getRequest } = await import("@tanstack/react-start/server");
    return getRequest();
  } catch {
    return undefined;
  }
}

function isVercelRuntime(): boolean {
  if (typeof process === "undefined") return false;
  return process.env["VERCEL"] === "1" || Boolean(process.env["VERCEL_ENV"]?.trim());
}

function extractValidIp(rawHeader: string | null | undefined): string | null {
  if (!rawHeader) return null;
  const candidate = rawHeader.split(",")[0]?.trim() ?? "";
  if (!candidate || candidate.length > MAX_RATE_LIMIT_IP_LENGTH) {
    return null;
  }
  return isIP(candidate) !== 0 ? candidate : null;
}

function resolveFeedbackRateLimitKey(request: Request | undefined): string | null {
  if (isVercelRuntime()) {
    const trustedIp =
      extractValidIp(request?.headers.get("x-real-ip")) ??
      extractValidIp(request?.headers.get("x-vercel-forwarded-for"));
    return trustedIp ? `submitFeedback:vercel:${trustedIp}` : null;
  }

  return "submitFeedback:local";
}

async function enforceFeedbackRateLimit(
  options?: SubmitFeedbackServerOptions,
): Promise<SubmitFeedbackResult | null> {
  const request = options?.request ?? (await tryGetCurrentRequest());
  const rateLimitKey = resolveFeedbackRateLimitKey(request);
  if (rateLimitKey === null) {
    console.error("Missing trusted Vercel client IP; rejecting feedback request");
    return { ok: false, error: FEEDBACK_RATE_LIMIT_ERROR_MESSAGE };
  }

  if (options?.rateLimiter) {
    try {
      const outcome = await options.rateLimiter.limit({ key: rateLimitKey });
      if (!outcome.success) {
        console.error("Feedback request blocked by configured rate limiter");
        return { ok: false, error: FEEDBACK_RATE_LIMIT_ERROR_MESSAGE };
      }
      return null;
    } catch {
      console.error("Configured feedback rate limiter failed; blocking request");
      return { ok: false, error: FEEDBACK_RATE_LIMIT_ERROR_MESSAGE };
    }
  }

  const configuredRuleId =
    options?.vercelRateLimitId?.trim() ||
    (typeof process !== "undefined"
      ? process.env["VERCEL_FEEDBACK_RATE_LIMIT_ID"]?.trim() ||
        process.env["VERCEL_AI_RATE_LIMIT_ID"]?.trim()
      : undefined);
  const isVercelProd =
    isVercelRuntime() &&
    (typeof process === "undefined" || process.env["NODE_ENV"] !== "development");
  const shouldUseVercelFirewall =
    Boolean(options?.vercelCheckRateLimit) || isVercelProd || Boolean(configuredRuleId);

  if (shouldUseVercelFirewall) {
    const ruleId = configuredRuleId || DEFAULT_SHARED_VERCEL_FIREWALL_RULE_ID;
    try {
      const checkFn =
        options?.vercelCheckRateLimit ?? (await import("@vercel/firewall")).checkRateLimit;
      const outcome = await checkFn(ruleId, {
        rateLimitKey,
        timeout: VERCEL_FIREWALL_TIMEOUT_MS,
        ...(request !== undefined ? { request } : {}),
      });
      if (outcome.rateLimited) {
        console.error("Feedback request blocked by Vercel Firewall rate limit");
        return { ok: false, error: FEEDBACK_RATE_LIMIT_ERROR_MESSAGE };
      }
      if (outcome.error) {
        console.error(
          `Vercel Firewall rate-limit rule '${ruleId}' unavailable (${outcome.error}); failing closed`,
        );
        return { ok: false, error: FEEDBACK_UNAVAILABLE_ERROR_MESSAGE };
      }
      return null;
    } catch {
      console.error(
        `Vercel Firewall feedback rate-limit check failed for rule '${ruleId}'; failing closed`,
      );
      return { ok: false, error: FEEDBACK_UNAVAILABLE_ERROR_MESSAGE };
    }
  }

  // Local development / unit tests only; production Vercel deployments never fall back here.
  const localLimiter = options?.fallbackRateLimiter ?? defaultLocalFeedbackRateLimiter;
  const nowMs = (options?.nowImpl ?? Date.now)();
  const localOutcome = localLimiter.limit(rateLimitKey, nowMs);
  if (!localOutcome.success) {
    console.error("Feedback request blocked by local rate limit");
    return { ok: false, error: FEEDBACK_RATE_LIMIT_ERROR_MESSAGE };
  }

  return null;
}

async function sendMailWithNodemailer(
  payload: FeedbackMailPayload,
  config: FeedbackSmtpConfig,
): Promise<void> {
  const transporter = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    auth: {
      user: config.user,
      pass: config.pass,
    },
    connectionTimeout: SMTP_CONNECTION_TIMEOUT_MS,
    greetingTimeout: SMTP_GREETING_TIMEOUT_MS,
    socketTimeout: SMTP_SOCKET_TIMEOUT_MS,
  });

  await transporter.sendMail({
    from: payload.from,
    to: payload.to,
    ...(payload.replyTo ? { replyTo: payload.replyTo } : {}),
    subject: payload.subject,
    text: payload.text,
  });
}

export async function executeSubmitFeedback(
  rawInput: unknown,
  options?: SubmitFeedbackServerOptions,
): Promise<SubmitFeedbackResult> {
  const parsed = submitFeedbackSchema.safeParse(rawInput);
  if (!parsed.success) {
    const firstMessage =
      parsed.error.issues[0]?.message ?? "Please check your feedback details and try again.";
    return { ok: false, error: firstMessage };
  }

  const rateLimitBlocked = await enforceFeedbackRateLimit(options);
  if (rateLimitBlocked) {
    return rateLimitBlocked;
  }

  // Honeypot trap: bots filling the hidden field receive a neutral success without touching SMTP.
  if (parsed.data.website && parsed.data.website.trim().length > 0) {
    return { ok: true, error: null };
  }

  const smtpConfig = options?.smtpConfig ?? (await resolveSmtpConfig());
  if (!smtpConfig) {
    console.error("Feedback service SMTP settings are not configured on the server");
    return { ok: false, error: FEEDBACK_UNAVAILABLE_ERROR_MESSAGE };
  }

  const categoryLabel = FEEDBACK_CATEGORY_LABELS[parsed.data.category];
  const senderAddress = sanitizeEmailHeader(smtpConfig.user);
  const recipientAddress = sanitizeEmailHeader(smtpConfig.toEmail);
  const mailPayload: FeedbackMailPayload = {
    from: `"FinLit" <${senderAddress}>`,
    to: recipientAddress,
    ...(parsed.data.email ? { replyTo: sanitizeEmailHeader(parsed.data.email) } : {}),
    subject: sanitizeEmailHeader(`[FinLit Feedback] ${categoryLabel}`),
    text: buildFeedbackPlainTextBody(parsed.data),
  };

  const sendFn = options?.sendMailImpl ?? sendMailWithNodemailer;
  try {
    await sendFn(mailPayload, smtpConfig);
    return { ok: true, error: null };
  } catch {
    console.error("Feedback email delivery failed");
    return { ok: false, error: FEEDBACK_DELIVERY_ERROR_MESSAGE };
  }
}
