import { createFileRoute } from "@tanstack/react-router";
import { FinLitApp } from "@/components/FinLitApp";

export const Route = createFileRoute("/")({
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
  component: FinLitApp,
});
