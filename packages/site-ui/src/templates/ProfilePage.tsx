import type { ReactNode } from "react";
import { cx } from "../lib/cx.ts";
import { PlayerHeader, type PlayerHeaderProps } from "../patterns/PlayerHeader.tsx";
import { Page } from "./SiteFrame.tsx";

export type ProfilePageProps = {
  header: PlayerHeaderProps;
  /** The active tab's content. */
  children: ReactNode;
  /** 320px side column on desktop (current deck, clan card); stacks under content on mobile. */
  aside?: ReactNode;
  className?: string;
};

/** Profile page: PlayerHeader with route tabs, then content and an optional side column. */
export function ProfilePage({ header, children, aside, className }: ProfilePageProps) {
  return (
    <Page className={cx("sc-profile", className)}>
      <PlayerHeader {...header} />
      <div className={cx("sc-profile__body", aside ? "sc-profile__body--aside" : undefined)}>
        <div className="sc-profile__main sc-stack">{children}</div>
        {aside ? <aside className="sc-profile__aside sc-stack">{aside}</aside> : null}
      </div>
    </Page>
  );
}
