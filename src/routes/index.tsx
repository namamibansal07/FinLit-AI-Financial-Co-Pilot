import { createFileRoute } from "@tanstack/react-router";
import { FinLitApp } from "@/components/FinLitApp";
import { getCurrentSessionUser } from "@/lib/auth.functions";
import type { AuthenticatedUser } from "@/lib/auth.types";
import { getUserPortfolioFn } from "@/lib/portfolio.functions";
import type { UserPortfolio } from "@/lib/portfolio.types";

type HomeLoaderData = {
  initialUser: AuthenticatedUser | null;
  initialPortfolio: UserPortfolio | null;
};

export const Route = createFileRoute("/")({
  loader: async (): Promise<HomeLoaderData> => {
    try {
      const initialUser = await getCurrentSessionUser();
      if (!initialUser) {
        return { initialUser: null, initialPortfolio: null };
      }
      try {
        const initialPortfolio = await getUserPortfolioFn();
        return { initialUser, initialPortfolio };
      } catch {
        return { initialUser, initialPortfolio: null };
      }
    } catch {
      return { initialUser: null, initialPortfolio: null };
    }
  },
  headers: ({ loaderData }) => {
    if (loaderData?.initialUser || loaderData?.initialPortfolio) {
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
  const { initialUser, initialPortfolio } = Route.useLoaderData();
  return <FinLitApp initialUser={initialUser} initialPortfolio={initialPortfolio} />;
}
