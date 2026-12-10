import type { ReactNode } from "react";
import { cx } from "../lib/cx.ts";
import { SiteUiLink } from "../lib/link.tsx";
import { Skeleton } from "../primitives/Skeleton.tsx";

/** Same shape as the official-news payload both Game Sites already fetch. */
export type NewsArticle = {
  title: string;
  url: string;
  /** ISO timestamp. */
  publishedAt: string;
  imageUrl?: string | null;
  category?: string;
};

export type HeroNewsProps = {
  articles: readonly NewsArticle[];
  /** Shows a skeleton while the first fetch is in flight. */
  loading?: boolean;
  /** Accessible name of the `<aside>`, e.g. "Latest Clash Royale news". */
  label: string;
  /** Visible heading. Default "Latest news". */
  heading?: ReactNode;
  /** CTA on each external story. Default "Read on Supercell". */
  readLabel?: ReactNode;
  /** Internal "All news" link (Clash has `/news`). */
  moreHref?: string;
  moreLabel?: ReactNode;
  /** Headlines to show (the first is featured with its image). Default 3. */
  limit?: number;
  /** `feature`: first story large with image, rest as a list. `list`: headlines only. */
  layout?: "feature" | "list";
  /** BCP 47 locale for dates. Default "en". */
  locale?: string;
  /** Overrides date formatting (Brawl passes its i18n `date()`). */
  formatDate?: (date: Date) => string;
  className?: string;
};

function defaultFormat(locale: string) {
  const formatter = new Intl.DateTimeFormat(locale, { month: "short", day: "numeric", timeZone: "UTC" });
  return (date: Date) => formatter.format(date);
}

/**
 * Official news beside a hero: up to `limit` headlines with dates. Renders
 * nothing when there are no articles and it is not loading, so a news outage
 * never leaves a broken panel. Story images are decorative.
 */
export function HeroNews({
  articles,
  loading = false,
  label,
  heading = "Latest news",
  readLabel = "Read on Supercell",
  moreHref,
  moreLabel = "All news",
  limit = 3,
  layout = "feature",
  locale = "en",
  formatDate,
  className,
}: HeroNewsProps) {
  const format = formatDate ?? defaultFormat(locale);
  const shown = articles.slice(0, Math.max(1, limit));
  if (!loading && shown.length === 0) return null;
  const [first, ...rest] = shown;
  const featured = layout === "feature" ? first : undefined;
  const listed = layout === "feature" ? rest : shown;

  return (
    <aside className={cx("sc-news", className)} aria-label={label} aria-busy={loading || undefined}>
      <div className="sc-news__header">
        <h2 className="sc-news__heading">{heading}</h2>
        {moreHref ? (
          <SiteUiLink href={moreHref} className="sc-link sc-news__more">
            {moreLabel}
          </SiteUiLink>
        ) : null}
      </div>
      {loading ? (
        <div className="sc-news__loading">
          <Skeleton shape="block" height={96} />
          <Skeleton width="80%" />
          <Skeleton width="60%" />
        </div>
      ) : (
        <>
          {featured ? (
            <a className="sc-news__feature" href={featured.url} target="_blank" rel="noreferrer noopener">
              {featured.imageUrl ? <img className="sc-news__image" src={featured.imageUrl} alt="" loading="lazy" decoding="async" /> : null}
              <span className="sc-news__body">
                <span className="sc-news__meta">
                  {featured.category ? <span>{featured.category}</span> : null}
                  <time dateTime={featured.publishedAt}>{format(new Date(featured.publishedAt))}</time>
                </span>
                <strong className="sc-news__title">{featured.title}</strong>
                <span className="sc-news__read">
                  {readLabel} <span aria-hidden="true">↗</span>
                </span>
              </span>
            </a>
          ) : null}
          {listed.length ? (
            <ul className="sc-news__list">
              {listed.map((article) => (
                <li key={article.url}>
                  <a className="sc-news__item" href={article.url} target="_blank" rel="noreferrer noopener">
                    <time className="sc-news__date sc-num" dateTime={article.publishedAt}>
                      {format(new Date(article.publishedAt))}
                    </time>
                    <span className="sc-news__item-title">{article.title}</span>
                    <span className="sc-visually-hidden"> (opens in a new tab)</span>
                  </a>
                </li>
              ))}
            </ul>
          ) : null}
        </>
      )}
    </aside>
  );
}
