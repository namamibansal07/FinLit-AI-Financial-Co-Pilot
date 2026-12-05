import { createServerFn } from "@tanstack/react-start";
import {
  type SubmitFeedbackInput,
  type SubmitFeedbackResult,
  submitFeedbackSchema,
} from "@/lib/feedback.types";

export const submitFeedbackFn = createServerFn({ method: "POST" })
  .inputValidator((data: SubmitFeedbackInput) => submitFeedbackSchema.parse(data))
  .handler(async ({ data }): Promise<SubmitFeedbackResult> => {
    const { executeSubmitFeedback } = await import("./feedback.server");
    return executeSubmitFeedback(data);
  });
