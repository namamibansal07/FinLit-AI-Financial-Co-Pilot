import { useEffect, useRef, useState } from "react";
import { CheckCircle2, Loader2, MessageSquare, Send } from "lucide-react";
import { submitFeedbackFn } from "@/lib/feedback.functions";
import {
  FEEDBACK_CATEGORIES,
  FEEDBACK_CATEGORY_LABELS,
  type FeedbackCategory,
  MAX_FEEDBACK_EMAIL_LENGTH,
  MAX_FEEDBACK_MESSAGE_LENGTH,
  MAX_FEEDBACK_NAME_LENGTH,
  type SubmitFeedbackInput,
  type SubmitFeedbackResult,
  submitFeedbackSchema,
} from "@/lib/feedback.types";

const DEFAULT_GENERIC_ERROR = "Unable to send feedback right now. Please try again later.";
const SUCCESS_MESSAGE = "Thank you! Your feedback has been sent.";

export type FeedbackSectionProps = {
  onSubmitFeedback?: ((input: SubmitFeedbackInput) => Promise<SubmitFeedbackResult>) | undefined;
};

export function FeedbackSection({ onSubmitFeedback }: FeedbackSectionProps) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [category, setCategory] = useState<FeedbackCategory>("general");
  const [message, setMessage] = useState("");
  const [website, setWebsite] = useState("");

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement | null>(null);
  const submittingRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    formRef.current?.reset();
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const trimmedLength = message.trim().length;

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submittingRef.current || isSubmitting) {
      return;
    }

    setErrorMessage(null);
    setSuccessMessage(null);

    const payload: SubmitFeedbackInput = {
      name,
      email,
      category,
      message,
      website,
    };

    const parsed = submitFeedbackSchema.safeParse(payload);
    if (!parsed.success) {
      const firstIssue =
        parsed.error.issues[0]?.message ?? "Please check your feedback details and try again.";
      setErrorMessage(firstIssue);
      return;
    }

    submittingRef.current = true;
    setIsSubmitting(true);

    try {
      const submitHandler =
        onSubmitFeedback ??
        ((validatedPayload: SubmitFeedbackInput) => submitFeedbackFn({ data: validatedPayload }));
      const result = await submitHandler(payload);
      if (!mountedRef.current) {
        return;
      }

      if (!result.ok) {
        setErrorMessage(result.error?.trim() || DEFAULT_GENERIC_ERROR);
        return;
      }

      setName("");
      setEmail("");
      setCategory("general");
      setMessage("");
      setWebsite("");
      formRef.current?.reset();
      setSuccessMessage(SUCCESS_MESSAGE);
    } catch {
      if (!mountedRef.current) {
        return;
      }
      setErrorMessage(DEFAULT_GENERIC_ERROR);
    } finally {
      if (mountedRef.current) {
        submittingRef.current = false;
        setIsSubmitting(false);
      }
    }
  }

  return (
    <section
      aria-labelledby="feedback-heading"
      className="glass-panel relative overflow-hidden rounded-3xl p-5 sm:p-8"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-20 -right-16 h-52 w-52 rounded-full bg-violet-500/10 blur-3xl"
      />

      <div className="relative grid gap-6 lg:grid-cols-12 lg:gap-8">
        <div className="space-y-3 lg:col-span-5">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.05] px-3 py-1 text-xs font-medium text-violet-300">
            <MessageSquare size={13} /> Product Feedback
          </span>
          <h2
            id="feedback-heading"
            className="text-xl font-semibold tracking-tight text-white sm:text-2xl"
          >
            Drop your thoughts and share feedback
          </h2>
          <p className="text-xs leading-relaxed text-zinc-400 sm:text-sm">
            Spotted an issue, have an idea for SIP planning tools, or want to share how this helped?
            Send a note directly to the team — no email app required.
          </p>
          <p className="text-xs text-zinc-500">
            Name and email are optional. Include your email only if you would like a reply.
          </p>
        </div>

        <form
          ref={formRef}
          onSubmit={(event) => void handleSubmit(event)}
          autoComplete="off"
          noValidate
          className="space-y-4 lg:col-span-7"
        >
          {/* Honeypot field hidden from human users and assistive tech */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -left-[9999px] h-px w-px overflow-hidden opacity-0"
          >
            <label htmlFor="feedback-website">Website</label>
            <input
              id="feedback-website"
              name="website"
              type="text"
              tabIndex={-1}
              autoComplete="off"
              value={website}
              onChange={(event) => setWebsite(event.target.value)}
            />
          </div>

          <div className="grid gap-3.5 sm:grid-cols-2">
            <div>
              <label
                htmlFor="feedback-name"
                className="mb-1.5 block text-xs font-medium text-zinc-300"
              >
                Name <span className="text-zinc-500">(optional)</span>
              </label>
              <input
                id="feedback-name"
                name="feedback-name"
                type="text"
                autoComplete="off"
                maxLength={MAX_FEEDBACK_NAME_LENGTH}
                value={name}
                onChange={(event) => {
                  setName(event.target.value);
                  if (successMessage) setSuccessMessage(null);
                }}
                disabled={isSubmitting}
                placeholder="Your name"
                className="h-10 w-full rounded-xl border border-white/15 bg-white/[0.04] px-3.5 text-sm text-white placeholder:text-zinc-500 focus:border-violet-400/60 focus:outline-none disabled:opacity-60"
              />
            </div>

            <div>
              <label
                htmlFor="feedback-email"
                className="mb-1.5 block text-xs font-medium text-zinc-300"
              >
                Email <span className="text-zinc-500">(optional)</span>
              </label>
              <input
                id="feedback-email"
                name="feedback-email"
                type="email"
                autoComplete="off"
                maxLength={MAX_FEEDBACK_EMAIL_LENGTH}
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value);
                  if (successMessage) setSuccessMessage(null);
                }}
                disabled={isSubmitting}
                placeholder="you@example.com"
                className="h-10 w-full rounded-xl border border-white/15 bg-white/[0.04] px-3.5 text-sm text-white placeholder:text-zinc-500 focus:border-violet-400/60 focus:outline-none disabled:opacity-60"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="feedback-category"
              className="mb-1.5 block text-xs font-medium text-zinc-300"
            >
              Category
            </label>
            <select
              id="feedback-category"
              name="category"
              value={category}
              onChange={(event) => {
                setCategory(event.target.value as FeedbackCategory);
                if (successMessage) setSuccessMessage(null);
              }}
              disabled={isSubmitting}
              className="h-10 w-full rounded-xl border border-white/15 bg-[#101018] px-3.5 text-sm text-white focus:border-violet-400/60 focus:outline-none disabled:opacity-60"
            >
              {FEEDBACK_CATEGORIES.map((categoryId) => (
                <option key={categoryId} value={categoryId} className="bg-[#101018] text-white">
                  {FEEDBACK_CATEGORY_LABELS[categoryId]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label htmlFor="feedback-message" className="text-xs font-medium text-zinc-300">
                Feedback message
              </label>
              <span className="text-xs text-zinc-400">
                {trimmedLength} / {MAX_FEEDBACK_MESSAGE_LENGTH.toLocaleString("en-IN")}
              </span>
            </div>
            <textarea
              id="feedback-message"
              name="message"
              rows={4}
              maxLength={MAX_FEEDBACK_MESSAGE_LENGTH}
              required
              aria-invalid={Boolean(errorMessage)}
              value={message}
              onChange={(event) => {
                setMessage(event.target.value);
                if (successMessage) setSuccessMessage(null);
                if (errorMessage) setErrorMessage(null);
              }}
              disabled={isSubmitting}
              placeholder="Share what worked well, anything confusing, or what you'd like to see next..."
              className="w-full resize-y rounded-xl border border-white/15 bg-white/[0.04] px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-violet-400/60 focus:outline-none disabled:opacity-60"
            />
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200"
            >
              {errorMessage}
            </div>
          )}

          {successMessage && (
            <div
              role="status"
              aria-live="polite"
              className="flex items-center gap-2 rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs font-medium text-emerald-200"
            >
              <CheckCircle2 size={15} className="shrink-0 text-emerald-400" />
              <span>{successMessage}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
            <button
              type="submit"
              disabled={isSubmitting}
              className="pill-primary inline-flex h-10 items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold shadow-[0_4px_18px_rgba(255,255,255,0.14)] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSubmitting ? (
                <>
                  <Loader2 size={15} className="animate-spin" /> Sending feedback...
                </>
              ) : (
                <>
                  <Send size={14} /> Send feedback
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </section>
  );
}
