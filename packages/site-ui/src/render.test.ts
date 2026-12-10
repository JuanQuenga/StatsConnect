// Server-renders components (through test/register.ts, which compiles TSX) and
// checks the semantics a migrating route relies on.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  DataTable,
  GameHero,
  HeroNews,
  HubHome,
  LeaderboardTable,
  PlayerHeader,
  SiteUiLinkProvider,
  SponsorSlot,
  StatCard,
  StatGrid,
  TabNav,
  Tabs,
  TabsList,
  TabsPanel,
  TabsTab,
  TierList,
  type DataTableColumn,
  type SiteUiLinkProps,
} from "./index.ts";

type Row = { tag: string; name: string; trophies: number; winRate: number; clan: string };
const rows: Row[] = [
  { tag: "#B", name: "Bravo", trophies: 8000, winRate: 0.51, clan: "Two" },
  { tag: "#A", name: "Alpha", trophies: 9000, winRate: 0.6, clan: "One" },
];
const columns: DataTableColumn<Row>[] = [
  { key: "name", header: "Player", role: "entity", sortValue: (r) => r.name, cell: (r) => r.name },
  { key: "trophies", header: "Trophies", role: "metric", sortValue: (r) => r.trophies, cell: (r) => r.trophies.toLocaleString("en") },
  { key: "winRate", header: "Win %", role: "metric", cell: (r) => `${r.winRate * 100}%` },
  { key: "clan", header: "Clan", cell: (r) => r.clan },
];

test("DataTable renders real table semantics with aria-sort on sortable headers", () => {
  const html = renderToStaticMarkup(
    h(DataTable<Row>, { columns, rows, getRowKey: (r) => r.tag, caption: "Top players", defaultSort: { key: "trophies", direction: "descending" } }),
  );
  assert.match(html, /^<div class="sc-table-wrap[^"]*"><table class="sc-table"/);
  assert.match(html, /<caption class="sc-visually-hidden">Top players<\/caption>/);
  assert.match(html, /<th scope="col" aria-sort="none" class="sc-th[^"]*"><button type="button" class="sc-th__sort">/);
  assert.match(html, /<th scope="col" aria-sort="descending" class="sc-th[^"]*is-sorted[^"]*"><button/);
  // Win % has no sortValue: no aria-sort, no button.
  assert.match(html, /<th scope="col" class="sc-th[^"]*">Win %<\/th>/);
  // Sorted descending by trophies: Alpha first; entity cell is the row header.
  assert.ok(html.indexOf("Alpha") < html.indexOf("Bravo"));
  assert.match(html, /<th scope="row" class="sc-td[^"]*sc-cell--entity[^"]*">Alpha<\/th>/);
  // Mobile: collapsed columns get the collapsible class and a toggle with aria-expanded/controls.
  assert.match(html, /class="sc-th sc-cell--end sc-num sc-col--collapsible"/);
  assert.match(html, /<button type="button" class="sc-row-toggle" aria-expanded="false" aria-controls="[^"]+" aria-label="Show details for row 1">/);
  assert.match(html, /<tr id="[^"]+" class="sc-tr-detail" hidden="">/);
});

test("LeaderboardTable adds podium tints, rate bars and tabular metrics", () => {
  const html = renderToStaticMarkup(
    h(LeaderboardTable<Row>, {
      rows,
      getRowKey: (r) => r.tag,
      getRank: (r) => (r.tag === "#A" ? 1 : 2),
      caption: "Leaderboard",
      entityHeader: "Player",
      entity: (r) => ({ name: r.name, sub: r.tag, icon: "/icon.png" }),
      metrics: [
        { key: "trophies", header: "Trophies", value: (r) => r.trophies },
        { key: "winRate", header: "Win %", value: (r) => r.winRate, rate: "win", format: (v) => `${(v * 100).toFixed(1)}%` },
      ],
      defaultSort: { key: "rank", direction: "ascending" },
    }),
  );
  assert.match(html, /class="sc-tr sc-tr--rank-1"/);
  assert.match(html, /class="sc-tr sc-tr--rank-2"/);
  assert.match(html, /<span class="sc-rate sc-rate--positive"><span class="sc-rate__bar" aria-hidden="true" style="width:60%"><\/span>/);
  assert.match(html, /<img src="\/icon.png" alt=""/);
});

test("in-page Tabs expose tablist, tab and tabpanel roles", () => {
  const html = renderToStaticMarkup(
    h(Tabs, { defaultValue: "a" }, h(TabsList, null, h(TabsTab, { value: "a" }, "Overview"), h(TabsTab, { value: "b" }, "Battles")), h(TabsPanel, { value: "a" }, "Panel A")),
  );
  assert.match(html, /role="tablist"/);
  assert.equal(html.match(/role="tab"/g)?.length, 2);
  assert.match(html, /aria-selected="true"/);
  assert.match(html, /role="tabpanel"/);
});

test("TabNav is a labelled nav with aria-current on the active route, through the link provider", () => {
  const RouterLink = (props: SiteUiLinkProps) => h("a", { ...props, "data-router": "" });
  const html = renderToStaticMarkup(
    h(SiteUiLinkProvider, {
      component: RouterLink,
      children: h(TabNav, {
        label: "Profile sections",
        items: [
          { label: "Overview", href: "/players/A", active: true },
          { label: "Battles", href: "/players/A/battles" },
          { label: "Supercell", href: "https://supercell.com" },
        ],
      }),
    }),
  );
  assert.match(html, /<nav class="sc-tabs__list sc-tabnav" aria-label="Profile sections">/);
  assert.match(html, /href="\/players\/A" class="sc-tab" aria-current="page" data-active="" data-router=""/);
  assert.ok(!/href="https:\/\/supercell.com"[^>]*data-router/.test(html), "external links bypass the router");
});

test("StatCard is a definition list with a tabular value and an accessible delta", () => {
  const html = renderToStaticMarkup(h(StatCard, { label: "Trophies", value: "7,412", delta: { value: "38", direction: "up", label: "38 gained today" } }));
  assert.match(html, /^<dl class="sc-stat"><dt class="sc-stat__label">Trophies<\/dt><dd class="sc-stat__value"><span class="sc-num">7,412<\/span>/);
  assert.match(html, /<span class="sc-visually-hidden">38 gained today<\/span>/);
});

test("PlayerHeader labels the group from the skin's entity names, caps stats at six, renders tabs", () => {
  const stats = Array.from({ length: 8 }, (_, i) => ({ label: `S${i}`, value: String(i) }));
  const clash = renderToStaticMarkup(
    h(PlayerHeader, { name: "juanq", tag: "#2PP0LYQ", game: "clash-royale", group: { name: "Toy Soldiers", href: "/clans/X" }, stats, tabs: [{ label: "Overview", href: "/p", active: true }], avatar: "/a.png" }),
  );
  assert.match(clash, /<h1 class="sc-player__name">juanq<\/h1>/);
  assert.match(clash, /<span class="sc-visually-hidden">Clan: <\/span>Toy Soldiers/);
  assert.equal(clash.match(/class="sc-stat"/g)?.length, 6);
  assert.match(clash, /aria-label="Profile sections"/);
  assert.match(clash, /<img src="\/a.png" alt=""/);
  const brawl = renderToStaticMarkup(h(PlayerHeader, { name: "x", game: "brawl-stars", group: { name: "Club X" } }));
  assert.match(brawl, /Club: /);
});

test("PlayerHeader can render the name as a paragraph for a sub-page whose own title is the h1", () => {
  const html = renderToStaticMarkup(h(PlayerHeader, { name: "juanq", headingLevel: "none" }));
  assert.match(html, /<p class="sc-player__name">juanq<\/p>/);
  assert.ok(!/<h[1-6]/.test(html));
});

test("GameHero art is decorative CSS and the season label falls back to the skin variable", () => {
  const html = renderToStaticMarkup(h(GameHero, { title: "Clash Royale stats", tagline: "Track it", search: h("input", { "aria-label": "Search" }) }));
  assert.match(html, /<div class="sc-hero__art" aria-hidden="true"><\/div>/);
  assert.match(html, /<h1 class="sc-hero__title">Clash Royale stats<\/h1>/);
  assert.match(html, /sc-hero__season--css/);
  assert.ok(!/<img/.test(html));
});

test("HubHome hero art is a <picture> with alt=\"\" and tiles carry their own data-game", () => {
  const html = renderToStaticMarkup(
    h(HubHome, {
      title: "One hub",
      heroArt: { wide: "/w.webp", mobile: "/m.webp" },
      games: [
        { game: "clash-royale", label: "Clash Royale", href: "/cr" },
        { game: "brawl-stars", label: "Brawl Stars", href: "/bs" },
      ],
    }),
  );
  assert.match(html, /<picture class="sc-hero__picture" aria-hidden="true"><source media="\(max-width: 639px\)" srcSet="\/m.webp"\/><img src="\/w.webp" alt=""/);
  assert.match(html, /<li data-game="clash-royale" class="sc-tile">/);
  assert.match(html, /<li data-game="brawl-stars" class="sc-tile">/);
});

test("HeroNews renders nothing without articles, a labelled aside with them", () => {
  assert.equal(renderToStaticMarkup(h(HeroNews, { articles: [], label: "News" })), "");
  const html = renderToStaticMarkup(
    h(HeroNews, {
      label: "Latest Clash Royale news",
      moreHref: "/news",
      articles: [
        { title: "One", url: "https://x/1", publishedAt: "2026-12-01T00:00:00Z", imageUrl: "/i.webp" },
        { title: "Two", url: "https://x/2", publishedAt: "2026-12-02T00:00:00Z" },
      ],
    }),
  );
  assert.match(html, /<aside class="sc-news" aria-label="Latest Clash Royale news">/);
  assert.match(html, /<img class="sc-news__image" src="\/i.webp" alt=""/);
  assert.match(html, /<time dateTime="2026-12-01T00:00:00Z">Dec 1<\/time>/);
  assert.match(html, /href="\/news"/);
});

test("TierList renders S–D rows with labelled lists", () => {
  type Card = { key: string; name: string; tier: string };
  const items: Card[] = [{ key: "a", name: "Hog", tier: "S" }];
  const html = renderToStaticMarkup(h(TierList<Card>, { label: "Tier list", items, getTier: (i) => i.tier }));
  assert.match(html, /<section class="sc-tierlist" aria-label="Tier list">/);
  assert.equal(html.match(/class="sc-tier sc-tier--/g)?.length, 5);
  assert.match(html, /<ul class="sc-tier__items" aria-label="S tier">/);
});

test("StatGrid wraps the grid in a size container and writes a column plan", () => {
  const html = renderToStaticMarkup(
    h(StatGrid, {
      columns: 3,
      children: [
        h(StatCard, { key: "a", label: "Top player", value: "8,249,369" }),
        h(StatCard, { key: "b", label: "Top club", value: "1,904,226" }),
        h(StatCard, { key: "c", label: "Events", value: "12" }),
      ],
    }),
  );
  assert.match(html, /^<div class="sc-stat-grid-host"><div class="sc-stat-grid sc-stat-grid--planned" style="--sc-stat-columns:3;--sc-stat-em:[\d.]+;--sc-stat-c0:\d/);
  assert.match(html, /--sc-stat-c1:2;--sc-stat-o1:span 2/, "a lone third card spans the row at phone width");
  assert.match(html, /--sc-stat-c0:1;/, "one column under 280px");
});

test("SponsorSlot is off by default and reserves fixed space when enabled", () => {
  assert.equal(renderToStaticMarkup(h(SponsorSlot, {})), "");
  assert.equal(renderToStaticMarkup(h(SponsorSlot, { enabled: false }, "Hidden")), "");
  const html = renderToStaticMarkup(h(SponsorSlot, { enabled: true, variant: "inline", label: "Advertisement" }, "Slot body"));
  assert.match(html, /<aside aria-label="Advertisement" class="sc-sponsor sc-sponsor--inline">/);
  assert.match(html, /<p class="sc-sponsor__label">Advertisement<\/p>/);
  assert.match(html, /<div class="sc-sponsor__body">Slot body<\/div>/);
});

test("DataTable spanning cells never span columns that collapse away", () => {
  // entity and the primary metric stay; win rate and clan collapse.
  const empty = renderToStaticMarkup(h(DataTable<Row>, { columns, rows: [], getRowKey: (row) => row.tag, caption: "Players" }));
  assert.match(empty, /<td class="sc-td sc-table__empty" colSpan="4">/);
  assert.match(empty, /<td class="sc-td sc-table__empty sc-table__empty--collapsed" colSpan="2">/);
  const filled = renderToStaticMarkup(h(DataTable<Row>, { columns, rows, getRowKey: (row) => row.tag, caption: "Players" }));
  // Visible while collapsed: 2 kept columns + the toggle column.
  assert.match(filled, /class="sc-tr-detail" hidden=""><td colSpan="3">/);
});
