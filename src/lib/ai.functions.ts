import { createServerFn } from "@tanstack/react-start";
import type { SipScenarioId } from "@/lib/sip-engine";

export type AskGroqInput = {
  fundCode: number;
  decision: SipScenarioId;
  annualReturnRate: number;
  customQuestion?: string | undefined;
};

export type AskGroqResult = {
  text: string | null;
  error: string | null;
};

export const askGroq = createServerFn({ method: "POST" })
  .inputValidator((data: AskGroqInput) => data)
  .handler(async ({ data }): Promise<AskGroqResult> => {
    const { executeAskGroq } = await import("./ai.server");
    return executeAskGroq(data);
  });
