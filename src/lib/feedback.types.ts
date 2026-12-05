import { z } from "zod";

export const MAX_FEEDBACK_NAME_LENGTH = 80;
export const MAX_FEEDBACK_EMAIL_LENGTH = 160;
export const MIN_FEEDBACK_MESSAGE_LENGTH = 5;
export const MAX_FEEDBACK_MESSAGE_LENGTH = 2_000;
export const MAX_FEEDBACK_HONEYPOT_LENGTH = 200;

export const FEEDBACK_CATEGORIES = ["general", "bug", "feature", "other"] as const;
export type FeedbackCategory = (typeof FEEDBACK_CATEGORIES)[number];

export const FEEDBACK_CATEGORY_LABELS: Record<FeedbackCategory, string> = {
  general: "General",
  bug: "Bug report",
  feature: "Feature request",
  other: "Other",
};

const HEADER_CONTROL_CHAR_RE = /[\r\n\0]/;
const NUL_CHAR_RE = /\0/;

export function containsHeaderControlChars(value: string): boolean {
  return HEADER_CONTROL_CHAR_RE.test(value);
}

const optionalNameSchema = z
  .string({ invalid_type_error: "Name must be text." })
  .refine(
    (value) => !containsHeaderControlChars(value),
    "Name contains invalid control characters.",
  )
  .transform((value) => value.trim())
  .refine(
    (value) => value.length <= MAX_FEEDBACK_NAME_LENGTH,
    `Name must be ${MAX_FEEDBACK_NAME_LENGTH} characters or fewer.`,
  )
  .transform((value) => (value.length > 0 ? value : undefined))
  .optional();

const optionalEmailSchema = z
  .string({ invalid_type_error: "Email must be text." })
  .refine(
    (value) => !containsHeaderControlChars(value),
    "Email contains invalid control characters.",
  )
  .transform((value) => value.trim())
  .refine(
    (value) => value.length <= MAX_FEEDBACK_EMAIL_LENGTH,
    `Email must be ${MAX_FEEDBACK_EMAIL_LENGTH} characters or fewer.`,
  )
  .refine(
    (value) => value.length === 0 || z.string().email().safeParse(value).success,
    "Please enter a valid email address or leave it blank.",
  )
  .transform((value) => (value.length > 0 ? value : undefined))
  .optional();

const messageSchema = z
  .string({
    required_error: "Please share your feedback before submitting.",
    invalid_type_error: "Feedback message must be text.",
  })
  .refine((value) => !NUL_CHAR_RE.test(value), "Feedback message contains invalid characters.")
  .transform((value) => value.trim())
  .refine((value) => value.length > 0, "Please share your feedback before submitting.")
  .refine(
    (value) => value.length >= MIN_FEEDBACK_MESSAGE_LENGTH,
    `Please share at least ${MIN_FEEDBACK_MESSAGE_LENGTH} characters of feedback.`,
  )
  .refine(
    (value) => value.length <= MAX_FEEDBACK_MESSAGE_LENGTH,
    `Feedback must be ${MAX_FEEDBACK_MESSAGE_LENGTH} characters or fewer.`,
  );

export const submitFeedbackSchema = z
  .object({
    name: optionalNameSchema,
    email: optionalEmailSchema,
    category: z.enum(FEEDBACK_CATEGORIES, {
      errorMap: () => ({ message: "Please select a valid feedback category." }),
    }),
    message: messageSchema,
    website: z
      .string({ invalid_type_error: "Invalid submission." })
      .max(MAX_FEEDBACK_HONEYPOT_LENGTH, "Invalid submission.")
      .optional(),
  })
  .strict();

export type SubmitFeedbackInput = z.input<typeof submitFeedbackSchema>;
export type ValidatedFeedbackInput = z.output<typeof submitFeedbackSchema>;

export type SubmitFeedbackResult = {
  ok: boolean;
  error: string | null;
};
