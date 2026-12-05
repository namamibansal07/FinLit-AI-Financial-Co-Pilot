import { createServerFn } from "@tanstack/react-start";
import type { AuthenticatedUser } from "@/lib/auth.types";

export const getCurrentSessionUser = createServerFn({ method: "GET" }).handler(
  async (): Promise<AuthenticatedUser | null> => {
    const { getAuthenticatedUser } = await import("./auth.server");
    return getAuthenticatedUser();
  },
);
