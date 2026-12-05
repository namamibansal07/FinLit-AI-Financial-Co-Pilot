import { createServerFn } from "@tanstack/react-start";
import type { AuthSessionState, AuthenticatedUser } from "@/lib/auth.types";

export const getCurrentSessionUser = createServerFn({ method: "GET" }).handler(
  async (): Promise<AuthenticatedUser | null> => {
    const { getAuthenticatedUser } = await import("./auth.server");
    return getAuthenticatedUser();
  },
);

export const getAuthSessionStateFn = createServerFn({ method: "GET" }).handler(
  async (): Promise<AuthSessionState> => {
    const { getAuthSessionState } = await import("./auth.server");
    return getAuthSessionState();
  },
);

export const clearRecoverySessionFn = createServerFn({ method: "POST" }).handler(
  async (): Promise<void> => {
    const { clearRecoverySessionOnServer } = await import("./auth.server");
    await clearRecoverySessionOnServer();
  },
);
