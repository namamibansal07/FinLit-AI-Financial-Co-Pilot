import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/auth/callback")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { handleAuthCallbackGet } = await import("@/lib/auth.server");
        return handleAuthCallbackGet(request);
      },
    },
  },
});
