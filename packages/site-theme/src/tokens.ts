/**
 * The neutral Network Shell values that tests and scripts need as data.
 * `tokens.css` is the source the browser reads; `tokens.test` keeps both in sync.
 */
export const shellColors = {
  "--sc-bg-0": "#0b0d12",
  "--sc-bg-1": "#12151c",
  "--sc-bg-2": "#191d26",
  "--sc-bg-3": "#212632",
  "--sc-line-1": "#232937",
  "--sc-line-2": "#323a4b",
  "--sc-fg-1": "#f2f4f8",
  "--sc-fg-2": "#a9b1c1",
  "--sc-fg-3": "#7f889b",
  "--sc-ink": "#0b0d12",
  "--sc-positive": "#3ecf8e",
  "--sc-negative": "#f0556a",
  "--sc-warning": "#f5b83d",
  "--sc-info": "#5aa9ff",
  "--sc-rank-1": "#f2c14e",
  "--sc-rank-2": "#c3cbd6",
  "--sc-rank-3": "#c98a5b",
} as const;

/** Surfaces any accent may sit on as text: canvas, cards, nested panels. */
export const accentSurfaces = ["--sc-bg-0", "--sc-bg-1", "--sc-bg-2"] as const;

/** Text colour on every accent fill. Never white. */
export const onAccentInk = shellColors["--sc-ink"];
