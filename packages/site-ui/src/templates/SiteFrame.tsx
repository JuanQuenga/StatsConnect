import type { ElementType, ReactNode } from "react";
import type { GameId } from "@statsconnect/site-theme";
import { cx } from "../lib/cx.ts";

export type SiteFrameProps = {
  /** The Site Navigation from `@statsconnect/site-nav`. */
  nav?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  /**
   * Sets `data-game` on the frame. Normally the app sets it on `<html>`;
   * pass it only for a nested preview (the gallery, a game tile).
   */
  game?: GameId;
  /** Skip link text. Default "Skip to content". */
  skipLabel?: string;
  mainId?: string;
  className?: string;
};

/**
 * The document frame: skip link, Site Navigation slot, `<main>`, footer.
 * Page content goes in `<Page>` (1280px, 16/24/32 gutters).
 */
export function SiteFrame({ nav, footer, children, game, skipLabel = "Skip to content", mainId = "main-content", className }: SiteFrameProps) {
  return (
    <div className={cx("sc-frame", className)} data-game={game}>
      <a className="sc-skip-link" href={`#${mainId}`}>
        {skipLabel}
      </a>
      {nav}
      <main id={mainId} tabIndex={-1} className="sc-frame__main">
        {children}
      </main>
      {footer}
    </div>
  );
}

/** Page width container: max 1280px, gutters 16 (mobile) / 24 (tablet) / 32 (desktop). */
export function Page({ children, className, as: Element = "div" }: { children: ReactNode; className?: string; as?: ElementType }) {
  return <Element className={cx("sc-page", className)}>{children}</Element>;
}

export type PageHeaderProps = {
  title: ReactNode;
  /** Small uppercase label above the title. */
  eyebrow?: ReactNode;
  /** Right side: "updated 5m ago", actions. */
  meta?: ReactNode;
  description?: ReactNode;
  headingLevel?: 1 | 2;
  className?: string;
};

/** Page title row: display-lg title, optional eyebrow, description and right-aligned meta. */
export function PageHeader({ title, eyebrow, meta, description, headingLevel = 1, className }: PageHeaderProps) {
  const Heading = `h${headingLevel}` as ElementType;
  return (
    <div className={cx("sc-page-header", className)}>
      <div className="sc-page-header__text">
        {eyebrow ? <p className="sc-eyebrow">{eyebrow}</p> : null}
        <Heading className="sc-page-header__title">{title}</Heading>
        {description ? <p className="sc-page-header__description">{description}</p> : null}
      </div>
      {meta ? <div className="sc-page-header__meta">{meta}</div> : null}
    </div>
  );
}

/** Section heading row (title-lg) with an optional trailing action. */
export function SectionHeader({ title, action, level = 2, id }: { title: ReactNode; action?: ReactNode; level?: 2 | 3; id?: string }) {
  const Heading = `h${level}` as ElementType;
  return (
    <div className="sc-section-header">
      <Heading className="sc-section-header__title" id={id}>
        {title}
      </Heading>
      {action ? <div className="sc-section-header__action">{action}</div> : null}
    </div>
  );
}
