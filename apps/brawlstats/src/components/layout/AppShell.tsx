import { FooterNotice } from "@/components/layout/FooterNotice";
import { CompanionBar } from "@/components/layout/CompanionBar";
import { SiteNav } from "@/components/layout/SiteNav";
import type { ReactNode } from "react";
import { useI18n } from "@/lib/i18n";
import { CommunityRequest } from "@statsconnect/monetization";

export function AppShell({ children }: { children: ReactNode }) {
  const { t, locale } = useI18n();
  return (
    <div className="brawl-site-frame relative z-0 flex min-h-svh flex-col">
      <a
        href="#maincontent"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-primary-foreground"
      >
        {t("nav.skip")}
      </a>
      <SiteNav />
      <CompanionBar />
      <main id="maincontent" className="flex-1" tabIndex={-1}>
        {children}
      </main>
      <CommunityRequest
        supportUrl={import.meta.env.VITE_STATSCONNECT_SUPPORT_URL}
        monthlySupportUrl={import.meta.env.VITE_STATSCONNECT_MONTHLY_SUPPORT_URL}
        supportPortalUrl={import.meta.env.VITE_STATSCONNECT_SUPPORT_PORTAL_URL}
        locale={locale}
      />
      <FooterNotice />
    </div>
  );
}
