import type { AnchorHTMLAttributes } from "react";
import { handleApplicationNavigation } from "./application-navigation";

/**
 * A plain link to another StatsConnect site. Inside the Hub's application shell
 * a same-origin destination swaps the mounted app without a reload; across
 * origins (production game hosts) it loads a new document, as ADR-0002 requires.
 */
export function ApplicationLink({ href, onClick, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  return (
    <a
      {...props}
      href={href}
      onClick={(event) => {
        onClick?.(event);
        handleApplicationNavigation(event, href);
      }}
    />
  );
}
