import type { ReactNode } from "react";
import { bem, cx } from "../lib/cx.ts";
import { podiumTone } from "../lib/podium.ts";
import { SiteUiLink } from "../lib/link.tsx";

export type EntityIcon = string | ReactNode;

function Icon({ icon, size, round }: { icon?: EntityIcon; size: number; round?: boolean }) {
  if (icon === undefined || icon === null) return null;
  return (
    <span className={cx("sc-entity__icon", round && "sc-entity__icon--round")} style={{ width: size, height: size }} aria-hidden="true">
      {typeof icon === "string" ? (
        // A failed image leaves the neutral bg-2 slot instead of a broken-image glyph.
        <img src={icon} alt="" width={size} height={size} loading="lazy" decoding="async" onError={(event) => { event.currentTarget.hidden = true; }} />
      ) : (
        icon
      )}
    </span>
  );
}

export type EntityProps = {
  name: ReactNode;
  href?: string;
  /** Image URL (decorative, 24px) or a node. */
  icon?: EntityIcon;
  /** Secondary line or trailing caption: a tag, a clan. */
  sub?: ReactNode;
  round?: boolean;
  className?: string;
};

/** Plain text of a node, for a `title` on text that may be cut with an ellipsis. */
const textOf = (node: ReactNode): string | undefined => (typeof node === "string" || typeof node === "number" ? String(node) : undefined);

/** Entity cell: 24px icon, name (link when `href`), caption. Left-aligned. Name and caption truncate with an ellipsis and carry the full text as a tooltip. */
export function Entity({ name, href, icon, sub, round, className }: EntityProps) {
  return (
    <span className={cx("sc-entity", className)}>
      <Icon icon={icon} size={24} round={round} />
      <span className="sc-entity__text">
        {href ? (
          <SiteUiLink href={href} className="sc-entity__name sc-link-quiet" title={textOf(name)}>
            {name}
          </SiteUiLink>
        ) : (
          <span className="sc-entity__name" title={textOf(name)}>{name}</span>
        )}
        {sub ? <span className="sc-entity__sub" title={textOf(sub)}>{sub}</span> : null}
      </span>
    </span>
  );
}

export type EntityChipProps = {
  name: ReactNode;
  href?: string;
  icon?: EntityIcon;
  /** Trailing tabular value, e.g. a win rate. */
  meta?: ReactNode;
  /** Renders a button instead of a link (selects something in place, e.g. opens a detail sheet). Ignored with `href`. */
  onSelect?: () => void;
  /** With `onSelect`: the chip's selected state (`aria-pressed`). */
  pressed?: boolean;
  /** Accessible name when the visible text is not enough (e.g. adds the stats). */
  label?: string;
  className?: string;
};

/** Compact pill-shaped chip: tier lists, tracked profiles, recent searches. */
export function EntityChip({ name, href, icon, meta, onSelect, pressed, label, className }: EntityChipProps) {
  const body = (
    <>
      <Icon icon={icon} size={20} />
      <span className="sc-chip__name" title={label ? undefined : textOf(name)}>{name}</span>
      {meta ? <span className="sc-chip__meta sc-num">{meta}</span> : null}
    </>
  );
  if (!href && onSelect) {
    return (
      <button type="button" className={cx("sc-chip sc-chip--link sc-chip--button", className)} aria-pressed={pressed ?? false} aria-label={label} title={label} onClick={onSelect}>
        {body}
      </button>
    );
  }
  return href ? (
    <SiteUiLink href={href} className={cx("sc-chip sc-chip--link", className)} aria-label={label} title={label}>
      {body}
    </SiteUiLink>
  ) : (
    <span className={cx("sc-chip", className)}>{body}</span>
  );
}

/** Rank number with a podium tint for 1–3. */
export function RankCell({ rank }: { rank: number }) {
  const tone = podiumTone(rank);
  return <span className={bem("sc-rank", { [tone ?? "plain"]: true })}>{rank}</span>;
}

export type AvatarProps = {
  src?: string;
  /** Initials or a glyph when there is no image. */
  fallback?: ReactNode;
  /** Pixel size. Default 64 (72 inside a PlayerHeader, 40 when compact, 56 on mobile). */
  size?: number;
  className?: string;
};

/** Square avatar, 8px radius, line-2 border. Decorative image (the name sits next to it). */
export function Avatar({ src, fallback, size, className }: AvatarProps) {
  return (
    <span className={cx("sc-avatar", className)} style={size ? { width: size, height: size } : undefined} aria-hidden="true">
      {src ? <img src={src} alt="" decoding="async" /> : <span className="sc-avatar__fallback">{fallback}</span>}
    </span>
  );
}
