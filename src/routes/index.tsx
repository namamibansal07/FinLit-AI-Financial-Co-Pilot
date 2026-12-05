import { createFileRoute } from "@tanstack/react-router";
import { FinLitApp } from "@/components/FinLitApp";
import { getAuthSessionStateFn } from "@/lib/auth.functions";
import type { AuthenticatedUser } from "@/lib/auth.types";
import { getUserPortfolioFn } from "@/lib/portfolio.functions";
import type { UserPortfolio } from "@/lib/portfolio.types";

type HomeLoaderData = {
  initialUser: AuthenticatedUser | null;
  initialPortfolio: UserPortfolio | null;
  initialRecoveryEmail: string | null;
};

export const Route = createFileRoute("/")({
  loader: async (): Promise<HomeLoaderData> => {
    try {
      const sessionState = await getAuthSessionStateFn();
      if (sessionState.recoveryEmail !== null) {
        return {
          initialUser: null,
          initialPortfolio: null,
          initialRecoveryEmail: sessionState.recoveryEmail,
        };
      }
      if (!sessionState.user) {
        return {
          initialUser: null,
          initialPortfolio: null,
          initialRecoveryEmail: null,
        };
      }
      try {
        const initialPortfolio = await getUserPortfolioFn();
        return {
          initialUser: sessionState.user,
          initialPortfolio,
          initialRecoveryEmail: null,
        };
      } catch {
        return {
          initialUser: sessionState.user,
          initialPortfolio: null,
          initialRecoveryEmail: null,
        };
      }
    } catch {
      return {
        initialUser: null,
        initialPortfolio: null,
        initialRecoveryEmail: null,
      };
    }
  },
  headers: ({ loaderData }) => {
    if (
      loaderData?.initialUser ||
      loaderData?.initialPortfolio ||
      typeof loaderData?.initialRecoveryEmail === "string"
    ) {
      return {
        "Cache-Control": "private, no-store",
        Vary: "Cookie",
      };
    }
    return {
      Vary: "Cookie",
    };
  },
  head: () => ({
    meta: [
      { title: "FinLit — AI Financial Co-Pilot" },
      {
        name: "description",
        content: "See what pausing your SIP during volatility could cost you, with an AI co-pilot.",
      },
      { property: "og:title", content: "FinLit — AI Financial Co-Pilot" },
      {
        property: "og:description",
        content: "See what pausing your SIP during volatility could cost you.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: IndexRoutePage,
});

function IndexRoutePage() {
  const { initialUser, initialPortfolio, initialRecoveryEmail } = Route.useLoaderData();
  return (
    <FinLitApp
      initialUser={initialUser}
      initialPortfolio={initialPortfolio}
      initialRecoveryEmail={initialRecoveryEmail}
    />
  );
}
