import { HeadContent, Outlet } from "@tanstack/react-router";
import { CommunityRequest } from "@statsconnect/monetization";
import { SiteFrame, SiteUiLinkProvider } from "@statsconnect/site-ui";
import { HubLink } from "@/lib/hub-links";
import { FooterNotice } from "./FooterNotice";
import { SiteNav } from "./SiteNav";

/** The Hub's Network Shell frame: Site Navigation, `<main>`, footer. `data-game="hub"` is on `<html>`. */
export function AppShell() {
  return (
    <SiteUiLinkProvider component={HubLink}>
      <HeadContent />
      <SiteFrame nav={<SiteNav />} footer={<FooterNotice />}>
        <Outlet />
      </SiteFrame>
      <CommunityRequest
        supportUrl={import.meta.env.VITE_STATSCONNECT_SUPPORT_URL}
        monthlySupportUrl={import.meta.env.VITE_STATSCONNECT_MONTHLY_SUPPORT_URL}
        supportPortalUrl={import.meta.env.VITE_STATSCONNECT_SUPPORT_PORTAL_URL}
      />
    </SiteUiLinkProvider>
  );
}
