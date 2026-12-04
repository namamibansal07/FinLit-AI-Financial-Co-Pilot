// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { defineConfig, type LovableViteTanstackOptions } from "@lovable.dev/vite-tanstack-config";

type NitroCloudflareConfig = NonNullable<
  Exclude<LovableViteTanstackOptions["nitro"], boolean | undefined>
>["cloudflare"] & {
  wrangler?: {
    ratelimits?: Array<{
      name: string;
      namespace_id: string;
      simple: { limit: number; period: 10 | 60 };
    }>;
  };
};

// `@lovable.dev/vite-tanstack-config` forwards `nitro.cloudflare` to Nitro's Vite plugin
// (`defu` merges `cloudflare.wrangler` into `dist/server/wrangler.json`), though its `.d.ts`
// only declares `nodeCompat` and `deployConfig`.
const cloudflareConfig: NitroCloudflareConfig = {
  wrangler: {
    ratelimits: [
      {
        name: "AI_RATE_LIMITER",
        namespace_id: "1001",
        simple: {
          limit: 15,
          period: 60,
        },
      },
    ],
  },
};

export default defineConfig({
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
  nitro: {
    cloudflare: cloudflareConfig,
  },
});
