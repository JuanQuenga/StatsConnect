import { Tabs as TabsPrimitive } from "@base-ui/react/tabs";
import type { ReactNode } from "react";
import { cx } from "../lib/cx.ts";
import { SiteUiLink } from "../lib/link.tsx";

/**
 * In-page tabs (Base UI): `role="tablist"`/`tab`/`tabpanel`, roving focus with
 * arrow keys, Home/End. The active tab carries a 2px accent underline.
 * For tabs that are routes (profile Overview/Battles/History), use `TabNav`.
 */
export function Tabs({ className, ...props }: TabsPrimitive.Root.Props & { className?: string }) {
  return <TabsPrimitive.Root className={cx("sc-tabs", className)} {...props} />;
}

export function TabsList({ className, ...props }: TabsPrimitive.List.Props & { className?: string }) {
  return <TabsPrimitive.List className={cx("sc-tabs__list", className)} {...props} />;
}

export function TabsTab({ className, ...props }: TabsPrimitive.Tab.Props & { className?: string }) {
  return <TabsPrimitive.Tab className={cx("sc-tab", className)} {...props} />;
}

export function TabsPanel({ className, ...props }: TabsPrimitive.Panel.Props & { className?: string }) {
  return <TabsPrimitive.Panel className={cx("sc-tabs__panel", className)} {...props} />;
}

export type TabNavItem = {
  label: ReactNode;
  href: string;
  /** Marks the current route (`aria-current="page"`). */
  active?: boolean;
  /** Small tabular count after the label. */
  count?: ReactNode;
};

/**
 * Route tabs: a `<nav>` of links with `aria-current="page"` on the active
 * one. Same look as `Tabs`. Scrolls horizontally inside itself on narrow
 * screens (never the page).
 */
export function TabNav({ items, label, className }: { items: readonly TabNavItem[]; label: string; className?: string }) {
  return (
    <nav className={cx("sc-tabs__list sc-tabnav", className)} aria-label={label}>
      {items.map((item) => (
        <SiteUiLink key={item.href} href={item.href} className="sc-tab" aria-current={item.active ? "page" : undefined} data-active={item.active ? "" : undefined}>
          {item.label}
          {item.count !== undefined ? <span className="sc-tab__count sc-num">{item.count}</span> : null}
        </SiteUiLink>
      ))}
    </nav>
  );
}
