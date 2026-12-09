import { FooterNotice } from "@/components/layout/FooterNotice";
import { CompanionBar } from "@/components/layout/CompanionBar";
import { SiteNav } from "@/components/layout/SiteNav";
import type { ReactNode } from "react";
import { useI18n } from "@/lib/i18n";
import { CommunityRequest } from "@statsconnect/monetization";
import { SiteFrame } from "@statsconnect/site-ui";

export function AppShell({ children }: { children: ReactNode }) {
  const { t, locale } = useI18n();
  return (
    <SiteFrame
      skipLabel={t("nav.skip")}
      mainId="maincontent"
      className="min-h-svh"
      nav={
        <>
          <SiteNav />
          <CompanionBar />
        </>
      }
      footer={
        <>
          <CommunityRequest
            supportUrl={import.meta.env.VITE_STATSCONNECT_SUPPORT_URL}
            monthlySupportUrl={import.meta.env.VITE_STATSCONNECT_MONTHLY_SUPPORT_URL}
            supportPortalUrl={import.meta.env.VITE_STATSCONNECT_SUPPORT_PORTAL_URL}
            locale={locale}
          />
          <FooterNotice />
        </>
      }
    >
      {children}
    </SiteFrame>
  );
}
