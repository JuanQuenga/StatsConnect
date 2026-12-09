import type { ReactNode } from "react";
import { cx } from "../lib/cx.ts";
import { TabNav, type TabNavItem } from "../primitives/Tabs.tsx";
import { Page, PageHeader } from "./SiteFrame.tsx";

export type RankingPageProps = {
  title: ReactNode;
  eyebrow?: ReactNode;
  description?: ReactNode;
  /** "updated 5m ago". */
  updated?: ReactNode;
  /** Route tabs (Players │ Clans │ …), or any node (in-page `<Tabs>`). */
  tabs?: readonly TabNavItem[] | ReactNode;
  tabsLabel?: string;
  /** `<FilterBar>`. */
  filters?: ReactNode;
  /** One `DataTable`/`LeaderboardTable` or `TierList`. */
  children: ReactNode;
  className?: string;
};

/** Every ranking or meta page: title row, Tabs, FilterBar, then one table or tier list. */
export function RankingPage({ title, eyebrow, description, updated, tabs, tabsLabel = "Ranking views", filters, children, className }: RankingPageProps) {
  return (
    <Page className={cx("sc-ranking", className)}>
      <PageHeader title={title} eyebrow={eyebrow} description={description} meta={updated ? <span className="sc-caption">{updated}</span> : undefined} />
      {Array.isArray(tabs) ? <TabNav items={tabs as readonly TabNavItem[]} label={tabsLabel} /> : (tabs as ReactNode)}
      {filters}
      <div className="sc-ranking__content">{children}</div>
    </Page>
  );
}
