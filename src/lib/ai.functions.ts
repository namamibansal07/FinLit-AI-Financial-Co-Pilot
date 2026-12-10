import { createServerFn } from "@tanstack/react-start";
import type { SipScenarioId } from "@/lib/sip-engine";

export type SampleAskGroqInput = {
  mode?: "sample" | undefined;
  fundCode: number;
  decision: SipScenarioId;
  annualReturnRate: number;
  customQuestion?: string | undefined;
};

export type PersonalAskGroqInput = {
  mode: "personal";
  investmentId: string;
  decision: SipScenarioId;
  annualReturnRate: number;
  customQuestion?: string | undefined;
};

export type AskGroqInput = SampleAskGroqInput | PersonalAskGroqInput;

export type AskGroqResult = {
  text: string | null;
  error: string | null;
  remainingConsultations?: number | null | undefined;
  retryAfterAt?: string | null | undefined;
};

export const askGroq = createServerFn({ method: "POST" })
  .inputValidator((data: AskGroqInput) => data)
  .handler(async ({ data }): Promise<AskGroqResult> => {
    const { executeAskGroq } = await import("./ai.server");
    return executeAskGroq(data);
  });
