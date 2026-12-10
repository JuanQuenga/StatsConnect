import type { ButtonHTMLAttributes, ReactNode } from "react";
import { bem, cx } from "../lib/cx.ts";
import { SiteUiLink } from "../lib/link.tsx";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type ButtonSize = "md" | "sm" | "icon" | "icon-sm";

type CommonProps = {
  variant?: ButtonVariant;
  /** `md` is the 36px control height, `sm` the 28px compact control. */
  size?: ButtonSize;
  /** Icon before the label. Decorative: hide it from assistive tech. */
  icon?: ReactNode;
  /** Icon after the label. */
  iconEnd?: ReactNode;
  className?: string;
  children?: ReactNode;
};

export type ButtonProps = CommonProps &
  (
    | ({ href?: undefined } & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "className" | "children">)
    | {
        /** Renders a link styled as a button. */
        href: string;
        target?: string;
        rel?: string;
        "aria-label"?: string;
        "aria-current"?: "page" | "true";
      }
  );

export function buttonClassName({ variant = "secondary", size = "md", className }: Pick<CommonProps, "variant" | "size" | "className"> = {}): string {
  return cx(bem("sc-btn", { [variant]: true, [size]: size !== "md" }), className);
}

/**
 * Primary is the only accent fill in the shell (text in `--game-on-accent`).
 * Secondary is a neutral bordered control, ghost is borderless, danger is
 * negative-tinted text. Defaults to `type="button"`.
 */
export function Button(props: ButtonProps) {
  const { variant, size, icon, iconEnd, className, children, ...rest } = props;
  const classes = buttonClassName({ variant, size, className });
  const content = (
    <>
      {icon ? <span className="sc-btn__icon" aria-hidden="true">{icon}</span> : null}
      {children}
      {iconEnd ? <span className="sc-btn__icon" aria-hidden="true">{iconEnd}</span> : null}
    </>
  );
  if (rest.href !== undefined) {
    const { href, ...anchor } = rest as { href: string } & Record<string, unknown>;
    return (
      <SiteUiLink href={href} className={classes} {...anchor}>
        {content}
      </SiteUiLink>
    );
  }
  const { type = "button", ...button } = rest as ButtonHTMLAttributes<HTMLButtonElement>;
  return (
    <button type={type} className={classes} {...button}>
      {content}
    </button>
  );
}
