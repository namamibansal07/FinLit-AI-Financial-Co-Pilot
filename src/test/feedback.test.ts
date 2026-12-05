import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { createTransportMock, sendMailMock } = vi.hoisted(() => ({
  createTransportMock: vi.fn(),
  sendMailMock: vi.fn(),
}));

vi.mock("nodemailer", () => ({
  default: {
    createTransport: createTransportMock,
  },
}));

import {
  FEEDBACK_DELIVERY_ERROR_MESSAGE,
  FEEDBACK_RATE_LIMIT_ERROR_MESSAGE,
  FEEDBACK_UNAVAILABLE_ERROR_MESSAGE,
  createInMemoryFeedbackRateLimiter,
  executeSubmitFeedback,
} from "@/lib/feedback.server";
import { MAX_FEEDBACK_MESSAGE_LENGTH } from "@/lib/feedback.types";

function makeFeedbackRequest(headers: Record<string, string> = {}): Request {
  return new Request("https://finlit.example/_serverFn/submitFeedbackFn", {
    method: "POST",
    headers,
  });
}

const VALID_PAYLOAD = {
  name: "Asha Mehta",
  email: "asha@example.com",
  category: "feature" as const,
  message: "Would love a CSV export option for SIP simulations.",
  website: "",
};

beforeEach(() => {
  createTransportMock.mockReset();
  sendMailMock.mockReset();
  sendMailMock.mockResolvedValue({ messageId: "<mock-msg-id@finlit.test>" });
  createTransportMock.mockReturnValue({
    sendMail: sendMailMock,
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("executeSubmitFeedback validation and header-injection protection", () => {
  it("rejects empty, whitespace-only, or too-short messages before rate limit or SMTP", async () => {
    for (const badMessage of ["", "   \n\t  ", "hi"]) {
      const result = await executeSubmitFeedback(
        {
          category: "general",
          message: badMessage,
        },
        {
          fallbackRateLimiter: createInMemoryFeedbackRateLimiter(),
        },
      );

      expect(result.ok).toBe(false);
      expect(result.error).toBeTruthy();
    }

    expect(createTransportMock).not.toHaveBeenCalled();
    expect(sendMailMock).not.toHaveBeenCalled();
  });

  it("rejects invalid email addresses while accepting empty or omitted optional email", async () => {
    const invalid = await executeSubmitFeedback(
      {
        category: "bug",
        email: "not-a-valid-email",
        message: "Chart legend overlaps on mobile viewport.",
      },
      {
        fallbackRateLimiter: createInMemoryFeedbackRateLimiter(),
      },
    );

    expect(invalid).toEqual({
      ok: false,
      error: "Please enter a valid email address or leave it blank.",
    });
    expect(sendMailMock).not.toHaveBeenCalled();
  });

  it("rejects CR/LF/NUL header-injection payloads in name, email, and message", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const crlfAttempts = [
      { ...VALID_PAYLOAD, name: "Asha\r\nBcc: attacker@evil.example" },
      { ...VALID_PAYLOAD, name: "Asha\n" },
      { ...VALID_PAYLOAD, email: "asha@example.com\r\nBcc: attacker@evil.example" },
      { ...VALID_PAYLOAD, email: "asha@example.com\n" },
      { ...VALID_PAYLOAD, email: "asha@example.com\0" },
      { ...VALID_PAYLOAD, message: "Hello\0injected" },
    ];

    for (const attempt of crlfAttempts) {
      const result = await executeSubmitFeedback(attempt, {
        fallbackRateLimiter: createInMemoryFeedbackRateLimiter(),
      });
      expect(result.ok).toBe(false);
      expect(result.error).toBeTruthy();
    }

    expect(createTransportMock).not.toHaveBeenCalled();
    expect(sendMailMock).not.toHaveBeenCalled();
    consoleSpy.mockRestore();
  });

  it("rejects messages longer than 2,000 characters and accepts exactly 2,000 characters", async () => {
    vi.stubEnv("SMTP_HOST", "smtp.gmail.com");
    vi.stubEnv("SMTP_PORT", "465");
    vi.stubEnv("SMTP_USER", "finlit2026.support@gmail.com");
    vi.stubEnv("SMTP_PASS", "test-app-password");
    vi.stubEnv("FEEDBACK_TO_EMAIL", "finlit2026.support@gmail.com");

    const tooLong = await executeSubmitFeedback(
      {
        category: "other",
        message: "x".repeat(MAX_FEEDBACK_MESSAGE_LENGTH + 1),
      },
      {
        fallbackRateLimiter: createInMemoryFeedbackRateLimiter(),
      },
    );
    expect(tooLong).toEqual({
      ok: false,
      error: `Feedback must be ${MAX_FEEDBACK_MESSAGE_LENGTH} characters or fewer.`,
    });
    expect(sendMailMock).not.toHaveBeenCalled();

    const exactLimit = await executeSubmitFeedback(
      {
        category: "other",
        message: "x".repeat(MAX_FEEDBACK_MESSAGE_LENGTH),
      },
      {
        fallbackRateLimiter: createInMemoryFeedbackRateLimiter(),
      },
    );
    expect(exactLimit).toEqual({ ok: true, error: null });
    expect(sendMailMock).toHaveBeenCalledTimes(1);
  });
});

describe("executeSubmitFeedback honeypot, SMTP config, delivery, and failure handling", () => {
  it("silently succeeds for honeypot submissions without checking SMTP or sending mail", async () => {
    const result = await executeSubmitFeedback(
      {
        ...VALID_PAYLOAD,
        website: "https://spam.example",
      },
      {
        fallbackRateLimiter: createInMemoryFeedbackRateLimiter(),
      },
    );

    expect(result).toEqual({ ok: true, error: null });
    expect(createTransportMock).not.toHaveBeenCalled();
    expect(sendMailMock).not.toHaveBeenCalled();
  });

  it("returns generic error when SMTP settings are missing and does not call Nodemailer", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("SMTP_HOST", "smtp.gmail.com");
    vi.stubEnv("SMTP_PORT", "465");
    vi.stubEnv("SMTP_USER", "");
    vi.stubEnv("SMTP_PASS", "");
    vi.stubEnv("FEEDBACK_TO_EMAIL", "finlit2026.support@gmail.com");

    const result = await executeSubmitFeedback(VALID_PAYLOAD, {
      fallbackRateLimiter: createInMemoryFeedbackRateLimiter(),
    });

    expect(result).toEqual({ ok: false, error: FEEDBACK_UNAVAILABLE_ERROR_MESSAGE });
    expect(createTransportMock).not.toHaveBeenCalled();
    expect(sendMailMock).not.toHaveBeenCalled();
    consoleSpy.mockRestore();
  });

  it("delivers plain-text email through mocked Nodemailer with Gmail SSL config and replyTo only", async () => {
    const secretAppPass = "super-secret-gmail-app-pw";
    vi.stubEnv("SMTP_HOST", "smtp.gmail.com");
    vi.stubEnv("SMTP_PORT", "465");
    vi.stubEnv("SMTP_USER", "finlit2026.support@gmail.com");
    vi.stubEnv("SMTP_PASS", secretAppPass);
    vi.stubEnv("FEEDBACK_TO_EMAIL", "finlit2026.support@gmail.com");

    const result = await executeSubmitFeedback(VALID_PAYLOAD, {
      fallbackRateLimiter: createInMemoryFeedbackRateLimiter(),
    });

    expect(result).toEqual({ ok: true, error: null });
    expect(createTransportMock).toHaveBeenCalledWith({
      host: "smtp.gmail.com",
      port: 465,
      secure: true,
      auth: {
        user: "finlit2026.support@gmail.com",
        pass: secretAppPass,
      },
      connectionTimeout: 5_000,
      greetingTimeout: 5_000,
      socketTimeout: 10_000,
    });

    expect(sendMailMock).toHaveBeenCalledTimes(1);
    const sentMail = sendMailMock.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(sentMail).toEqual({
      from: '"FinLit" <finlit2026.support@gmail.com>',
      to: "finlit2026.support@gmail.com",
      replyTo: "asha@example.com",
      subject: "[FinLit Feedback] Feature request",
      text: expect.stringContaining("Would love a CSV export option for SIP simulations."),
    });
    expect(sentMail).not.toHaveProperty("html");
    expect(String(sentMail["from"])).not.toContain("asha@example.com");
  });

  it("omits replyTo when optional email is blank and handles SMTP errors without leaking secrets", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const secretAppPass = "leak-check-smtp-pass-999";
    vi.stubEnv("SMTP_HOST", "smtp.gmail.com");
    vi.stubEnv("SMTP_PORT", "465");
    vi.stubEnv("SMTP_USER", "finlit2026.support@gmail.com");
    vi.stubEnv("SMTP_PASS", secretAppPass);
    vi.stubEnv("FEEDBACK_TO_EMAIL", "finlit2026.support@gmail.com");

    sendMailMock.mockRejectedValueOnce(
      new Error(`Authentication failed for ${secretAppPass} on smtp.gmail.com`),
    );

    const failed = await executeSubmitFeedback(
      {
        name: "   ",
        email: "   ",
        category: "bug",
        message: "Testing failure safety without diagnostic leaks.",
      },
      {
        fallbackRateLimiter: createInMemoryFeedbackRateLimiter(),
      },
    );

    expect(failed).toEqual({ ok: false, error: FEEDBACK_DELIVERY_ERROR_MESSAGE });
    const sentArgs = sendMailMock.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(sentArgs).not.toHaveProperty("replyTo");
    expect(JSON.stringify(failed)).not.toContain(secretAppPass);
    expect(JSON.stringify(failed)).not.toContain("smtp.gmail.com");
    expect(JSON.stringify(consoleSpy.mock.calls)).not.toContain(secretAppPass);
    consoleSpy.mockRestore();
  });
});

describe("executeSubmitFeedback Vercel Firewall and local rate limiting", () => {
  it("reuses existing Vercel Firewall rule with isolated submitFeedback key namespace", async () => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("SMTP_HOST", "smtp.gmail.com");
    vi.stubEnv("SMTP_PORT", "465");
    vi.stubEnv("SMTP_USER", "finlit2026.support@gmail.com");
    vi.stubEnv("SMTP_PASS", "test-pass");
    vi.stubEnv("FEEDBACK_TO_EMAIL", "finlit2026.support@gmail.com");

    const checkRateLimitMock = vi.fn(async () => ({ rateLimited: false }));
    const request = makeFeedbackRequest({
      "x-real-ip": "203.0.113.42",
      "cf-connecting-ip": "198.51.100.1",
      "x-forwarded-for": "198.51.100.9",
    });

    const result = await executeSubmitFeedback(VALID_PAYLOAD, {
      request,
      vercelCheckRateLimit: checkRateLimitMock,
    });

    expect(result).toEqual({ ok: true, error: null });
    expect(checkRateLimitMock).toHaveBeenCalledTimes(1);
    expect(checkRateLimitMock).toHaveBeenCalledWith("ask-groq", {
      rateLimitKey: "submitFeedback:vercel:203.0.113.42",
      request,
      timeout: 1_500,
    });
    expect(sendMailMock).toHaveBeenCalledTimes(1);
  });

  it("fails closed on Vercel when trusted IP headers are absent or Firewall denies/errors", async () => {
    vi.stubEnv("VERCEL", "1");
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const checkRateLimitMock = vi.fn(async () => ({ rateLimited: false }));
    const fallbackLimiter = createInMemoryFeedbackRateLimiter();
    const fallbackSpy = vi.spyOn(fallbackLimiter, "limit");

    const missingIp = await executeSubmitFeedback(VALID_PAYLOAD, {
      request: makeFeedbackRequest({
        "cf-connecting-ip": "203.0.113.55",
        "x-forwarded-for": "198.51.100.99",
      }),
      vercelCheckRateLimit: checkRateLimitMock,
      fallbackRateLimiter: fallbackLimiter,
    });
    expect(missingIp).toEqual({ ok: false, error: FEEDBACK_RATE_LIMIT_ERROR_MESSAGE });
    expect(checkRateLimitMock).not.toHaveBeenCalled();

    checkRateLimitMock.mockResolvedValueOnce({ rateLimited: true });
    const blocked = await executeSubmitFeedback(VALID_PAYLOAD, {
      request: makeFeedbackRequest({ "x-vercel-forwarded-for": "203.0.113.77" }),
      vercelCheckRateLimit: checkRateLimitMock,
      fallbackRateLimiter: fallbackLimiter,
    });
    expect(blocked).toEqual({ ok: false, error: FEEDBACK_RATE_LIMIT_ERROR_MESSAGE });

    checkRateLimitMock.mockResolvedValueOnce({
      rateLimited: false,
      error: "not-found",
    } as { rateLimited: boolean; error?: "not-found" | "blocked" });
    const ruleMissing = await executeSubmitFeedback(VALID_PAYLOAD, {
      request: makeFeedbackRequest({ "x-real-ip": "198.51.100.42" }),
      vercelCheckRateLimit: checkRateLimitMock,
      fallbackRateLimiter: fallbackLimiter,
    });
    expect(ruleMissing).toEqual({ ok: false, error: FEEDBACK_UNAVAILABLE_ERROR_MESSAGE });

    checkRateLimitMock.mockRejectedValueOnce(new Error("Edge timeout"));
    const threw = await executeSubmitFeedback(VALID_PAYLOAD, {
      request: makeFeedbackRequest({ "x-real-ip": "198.51.100.42" }),
      vercelCheckRateLimit: checkRateLimitMock,
      fallbackRateLimiter: fallbackLimiter,
    });
    expect(threw).toEqual({ ok: false, error: FEEDBACK_UNAVAILABLE_ERROR_MESSAGE });

    expect(fallbackSpy).not.toHaveBeenCalled();
    expect(sendMailMock).not.toHaveBeenCalled();
    expect(JSON.stringify(consoleSpy.mock.calls)).not.toContain("203.0.113.77");
    consoleSpy.mockRestore();
  });

  it("enforces local rate limit outside Vercel and recovers after window expiry", async () => {
    vi.stubEnv("VERCEL", "");
    vi.stubEnv("VERCEL_ENV", "");
    vi.stubEnv("SMTP_HOST", "smtp.gmail.com");
    vi.stubEnv("SMTP_PORT", "465");
    vi.stubEnv("SMTP_USER", "finlit2026.support@gmail.com");
    vi.stubEnv("SMTP_PASS", "test-pass");
    vi.stubEnv("FEEDBACK_TO_EMAIL", "finlit2026.support@gmail.com");
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const limiter = createInMemoryFeedbackRateLimiter({
      maxRequests: 5,
      windowMs: 60_000,
    });
    let currentTime = 1_700_000_000_000;

    for (let i = 0; i < 5; i += 1) {
      const ok = await executeSubmitFeedback(VALID_PAYLOAD, {
        fallbackRateLimiter: limiter,
        nowImpl: () => currentTime,
      });
      expect(ok).toEqual({ ok: true, error: null });
    }
    expect(sendMailMock).toHaveBeenCalledTimes(5);

    const sixth = await executeSubmitFeedback(VALID_PAYLOAD, {
      fallbackRateLimiter: limiter,
      nowImpl: () => currentTime,
    });
    expect(sixth).toEqual({ ok: false, error: FEEDBACK_RATE_LIMIT_ERROR_MESSAGE });
    expect(sendMailMock).toHaveBeenCalledTimes(5);

    currentTime += 60_001;
    const recovered = await executeSubmitFeedback(VALID_PAYLOAD, {
      fallbackRateLimiter: limiter,
      nowImpl: () => currentTime,
    });
    expect(recovered).toEqual({ ok: true, error: null });
    expect(sendMailMock).toHaveBeenCalledTimes(6);

    consoleSpy.mockRestore();
  });
});
