import type { ElementType, HTMLAttributes, ReactNode } from "react";
import { bem, cx } from "../lib/cx.ts";
import { SiteUiLink } from "../lib/link.tsx";

export type CardProps = HTMLAttributes<HTMLElement> & {
  /** Element to render. Default `section`. */
  as?: ElementType;
  /** `nested` is elevation 2 (bg-2 + line-2), `dashed` a placeholder slot. */
  variant?: "default" | "nested" | "dashed";
  /** Remove the body padding (tables, media). */
  flush?: boolean;
};

/** Elevation 1: bg-1 surface with a line-1 hairline, 8px radius, no shadow. */
export function Card({ as: Element = "section", variant = "default", flush, className, ...props }: CardProps) {
  return <Element className={cx(bem("sc-card", { nested: variant === "nested", dashed: variant === "dashed", flush }), className)} {...props} />;
}

export type CardHeaderProps = Omit<HTMLAttributes<HTMLDivElement>, "title"> & {
  title?: ReactNode;
  /** Small uppercase label above the title. */
  eyebrow?: ReactNode;
  /** Right-aligned slot: a link, a badge, a timestamp. */
  action?: ReactNode;
  /** Heading level of the title. Default 2. */
  level?: 2 | 3 | 4;
};

export function CardHeader({ title, eyebrow, action, level = 2, className, children, ...props }: CardHeaderProps) {
  const Heading = `h${level}` as ElementType;
  return (
    <div className={cx("sc-card__header", className)} {...props}>
      <div className="sc-card__heading">
        {eyebrow ? <p className="sc-card__eyebrow">{eyebrow}</p> : null}
        {title ? <Heading className="sc-card__title">{title}</Heading> : null}
        {children}
      </div>
      {action ? <div className="sc-card__action">{action}</div> : null}
    </div>
  );
}

export function CardBody({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cx("sc-card__body", className)} {...props} />;
}

export function CardFooter({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cx("sc-card__footer", className)} {...props} />;
}

export type LinkCardProps = {
  href: string;
  title: ReactNode;
  description?: ReactNode;
  icon?: ReactNode;
  className?: string;
};

/** A whole-card link (Explore grids). Hover lifts to elevation 2. */
export function LinkCard({ href, title, description, icon, className }: LinkCardProps) {
  return (
    <SiteUiLink href={href} className={cx("sc-card sc-card--link", className)}>
      {icon ? <span className="sc-card__icon" aria-hidden="true">{icon}</span> : null}
      <span className="sc-card__link-text">
        <span className="sc-card__link-title">{title}</span>
        {description ? <span className="sc-card__link-description">{description}</span> : null}
      </span>
      <span className="sc-card__chevron" aria-hidden="true"><svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" focusable="false"><path d="m6 4 4 4-4 4" /></svg></span>
    </SiteUiLink>
  );
}
