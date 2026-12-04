import { type ReactElement, useEffect, useState } from "react";
import { ResponsiveContainer } from "recharts";

/**
 * Delays Recharts mounting until after client hydration so SSR and initial
 * client markup match identically (preventing React hydration mismatches).
 */
export function ClientChart({
  height,
  fallbackWidth = 480,
  children,
}: {
  height: number;
  fallbackWidth?: number | undefined;
  children: ReactElement;
}) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) {
    return (
      <div style={{ height }} className="w-full rounded-xl bg-white/[0.03]" aria-hidden="true" />
    );
  }

  return (
    <ResponsiveContainer
      width="100%"
      height={height}
      debounce={60}
      initialDimension={{ width: fallbackWidth, height }}
    >
      {children}
    </ResponsiveContainer>
  );
}
