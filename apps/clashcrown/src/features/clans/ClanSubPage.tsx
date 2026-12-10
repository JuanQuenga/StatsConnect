import type { ReactNode } from "react";
import { ProfilePage } from "@statsconnect/site-ui";
import type { Clan } from "@/lib/clash/domain";
import { useClanAcquisition } from "@/lib/clash/profileAcquisition";
import { SaveClanButton, ShareClanButton, useClanHeader, useFallbackClanHeader, type ClanTab } from "./clanHeader";

type SubPageProps = {
  tag: string;
  active: Exclude<ClanTab, "overview">;
  /** Name known from the sub-page's own data, for the header while the profile loads. */
  fallbackName?: string;
  /** The sub-page's title (its `h1`) and content. */
  children: ReactNode;
  aside?: ReactNode;
};

/**
 * A clan sub-page (War, Manage) in the clan's ProfilePage. The clan profile
 * shares its query key with the Overview tab, so arriving from there costs
 * nothing; until it resolves, or if it fails, the header shows the name and
 * tag only. The sub-page's own title is the `h1`, so the header name is a
 * paragraph (`headingLevel: "none"`). Refresh stays on Overview.
 */
export function ClanSubPage({ tag, active, fallbackName, children, aside }: SubPageProps) {
  const clan = useClanAcquisition(tag);
  return clan.data
    ? <LiveHeaderPage clan={clan.data} tag={tag} active={active} aside={aside}>{children}</LiveHeaderPage>
    : <FallbackHeaderPage tag={tag} active={active} fallbackName={fallbackName} aside={aside}>{children}</FallbackHeaderPage>;
}

function LiveHeaderPage({ clan, tag, active, aside, children }: Omit<SubPageProps, "fallbackName"> & { clan: Clan }) {
  const header = useClanHeader(clan, active, { routeTag: tag });
  return (
    <ProfilePage
      header={{ ...header, headingLevel: "none", trackAction: <SaveClanButton clan={clan} />, shareAction: <ShareClanButton clan={clan} /> }}
      aside={aside}
    >
      {children}
    </ProfilePage>
  );
}

function FallbackHeaderPage({ tag, active, fallbackName, aside, children }: SubPageProps) {
  const header = useFallbackClanHeader(tag, active, fallbackName);
  return <ProfilePage header={{ ...header, headingLevel: "none" }} aside={aside}>{children}</ProfilePage>;
}

/** The sub-page title row: the page's `h1` with an optional caption and actions. */
export function SubPageTitle({ title, caption, action }: { title: ReactNode; caption?: ReactNode; action?: ReactNode }) {
  return (
    <div className="sc-section-header cr-subpage-title">
      <div className="sc-stack cr-tight">
        <h1 className="sc-section-header__title cr-subpage-title__heading">{title}</h1>
        {caption ? <p className="sc-caption">{caption}</p> : null}
      </div>
      {action ? <div className="sc-section-header__action">{action}</div> : null}
    </div>
  );
}
