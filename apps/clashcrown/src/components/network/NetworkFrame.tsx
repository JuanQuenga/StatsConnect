import type { ReactNode } from "react";
import { CommunityLinks, CommunityRequest } from "@statsconnect/monetization";
import { Page, SiteFrame, SiteUiLink } from "@statsconnect/site-ui";
import { ClashSiteNavigation, FOOTER_COLUMNS } from "@/components/portfolio/Layout";
import { useI18n } from "@/lib/i18n";

const creatorCode = import.meta.env.VITE_SUPERCELL_CREATOR_CODE?.trim();

/**
 * The Network Shell frame for migrated routes: skip link, Site Navigation,
 * `<main>` on the `--sc-bg-0` canvas, and a neutral footer. No arena
 * backdrop, castle wall or report-sheet chrome. `data-game="clash-royale"`
 * on `<html>` supplies the skin.
 */
export function NetworkFrame({ children }: { children: ReactNode }) {
  const { locale } = useI18n();
  return (
    <>
      <SiteFrame className="cr-shell" nav={<ClashSiteNavigation />} footer={<NetworkFooter />} mainId="maincontent">
        {children}
      </SiteFrame>
      <CommunityRequest
        supportUrl={import.meta.env.VITE_STATSCONNECT_SUPPORT_URL}
        monthlySupportUrl={import.meta.env.VITE_STATSCONNECT_MONTHLY_SUPPORT_URL}
        supportPortalUrl={import.meta.env.VITE_STATSCONNECT_SUPPORT_PORTAL_URL}
        locale={locale}
      />
    </>
  );
}

function NetworkFooter() {
  const { t, locale } = useI18n();
  return (
    <footer className="cr-footer-shell">
      <Page className="cr-footer-shell__top">
        <div className="cr-footer-shell__brand">
          <SiteUiLink href="/" className="cr-footer-shell__logo">Clash Royale</SiteUiLink>
          <p className="sc-muted">StatsConnect</p>
        </div>
        <nav className="cr-footer-shell__links" aria-label="Footer">
          {FOOTER_COLUMNS.map((column) => (
            <div key={column.title}>
              <p className="cr-footer-shell__heading">{column.key ? t(column.key) : column.title}</p>
              <ul>
                {column.links.map((link) => (
                  <li key={link.href}>
                    <SiteUiLink href={link.href}>{link.label}</SiteUiLink>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
      </Page>
      <Page className="cr-footer-shell__legal">
        <CommunityLinks
          supportUrl={import.meta.env.VITE_STATSCONNECT_SUPPORT_URL}
          monthlySupportUrl={import.meta.env.VITE_STATSCONNECT_MONTHLY_SUPPORT_URL}
          supportPortalUrl={import.meta.env.VITE_STATSCONNECT_SUPPORT_PORTAL_URL}
          locale={locale}
        />
        {creatorCode ? <p>Support this site in the Clash Royale Shop with creator code <strong>{creatorCode}</strong>.</p> : null}
        <p>
          {t("footer.disclaimer")} See Supercell&rsquo;s{" "}
          <a href="https://supercell.com/en/fan-content-policy/" target="_blank" rel="noreferrer noopener">Fan Content Policy</a>
          . © {new Date().getFullYear()} StatsConnect.
        </p>
      </Page>
    </footer>
  );
}
