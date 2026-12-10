/**
 * The StatsConnect brand: the Nexus Tiles mark (two squircle tiles fused across
 * a diagonal bridge) and the two-weight wordmark. The mark is the single-ink
 * variant of brand/statsconnect-mark.svg: the bridge takes `currentColor` and the
 * tiles the same ink at 52%, so it follows the shell's text tokens on any surface.
 */
const BRIDGE =
  "M 38 10 H 48.5 C 51.54 10 54 12.46 54 15.5 V 26 C 54 29.04 51.54 31.5 48.5 31.5 H 41.5 C 36 31.5 31.5 36 31.5 41.5 V 48.5 C 31.5 51.54 29.04 54 26 54 H 15.5 C 12.46 54 10 51.54 10 48.5 V 38 C 10 34.96 12.46 32.5 15.5 32.5 H 22.5 C 28 32.5 32.5 28 32.5 22.5 V 15.5 C 32.5 12.46 34.96 10 38 10 Z";

export function StatsConnectMark({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 64 64" fill="none" aria-hidden="true" focusable="false">
      <rect x="10" y="10" width="16" height="16" rx="5.5" fill="currentColor" fillOpacity="0.52" />
      <rect x="38" y="38" width="16" height="16" rx="5.5" fill="currentColor" fillOpacity="0.52" />
      <path d={BRIDGE} fill="currentColor" />
    </svg>
  );
}

/** "Stats" bold in the primary text colour, "Connect" regular in the secondary. */
export function StatsConnectWordmark({ className }: { className?: string }) {
  return (
    <span className={className ? `sc-wordmark ${className}` : "sc-wordmark"}>
      <span className="sc-wordmark__stats">Stats</span>
      <span className="sc-wordmark__connect">Connect</span>
    </span>
  );
}
