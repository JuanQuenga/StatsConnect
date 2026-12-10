// Network Shell gallery (development only; see routes/dev.ui.tsx): every @statsconnect/site-ui primitive, pattern and
// template with Clash Royale and Brawl Stars sample data. Not linked from
// navigation and served with `noindex`. `?game=` picks the data-game skin,
// `?only=<section>` renders one section (used for screenshots).
import "@statsconnect/site-ui/styles.css";
import { Link, getRouteApi, useNavigate } from "@tanstack/react-router";
import { gallerySections as sections, type GallerySection as Section } from "./gallery-sections";
import { gameIds, gameSites, type GameId, type GameSiteId } from "@statsconnect/site-theme/games";
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  DataTable,
  Dialog,
  DialogClose,
  DialogContent,
  DialogTrigger,
  EmptyState,
  Entity,
  EntityChip,
  FilterBar,
  GameLanding,
  HeroNews,
  HubHome,
  Input,
  LeaderboardTable,
  Menu,
  MenuCheckboxItem,
  MenuContent,
  MenuGroup,
  MenuItem,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuTrigger,
  Notice,
  Page,
  PlayerHeader,
  ProfilePage,
  RankingPage,
  RateBar,
  SectionHeader,
  Select,
  Separator,
  SiteFrame,
  SiteUiLinkProvider,
  Skeleton,
  SkeletonText,
  Sparkline,
  StatCard,
  StatGrid,
  TabNav,
  Tabs,
  TabsList,
  TabsPanel,
  TabsTab,
  TierList,
  type DataTableColumn,
  type LeaderboardMetric,
  type NewsArticle,
  type SiteUiLinkProps,
  type StatCardProps,
  type TierItem,
} from "@statsconnect/site-ui";
import { ChevronDown, Compass, Layers, ListOrdered, RefreshCw, Search, Share2, Star, Swords, Trophy } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { gameIcons, seasonArt } from "virtual:statsconnect-season-art";
import archerQueen from "../../../clashcrown/public/images/cards/archer-queen.png";
import cannon from "../../../clashcrown/public/images/cards/cannon.png";
import fireball from "../../../clashcrown/public/images/cards/fireball.png";
import firecracker from "../../../clashcrown/public/images/cards/firecracker.png";
import giant from "../../../clashcrown/public/images/cards/giant.png";
import goblinBarrel from "../../../clashcrown/public/images/cards/goblin-barrel.png";
import goldenKnight from "../../../clashcrown/public/images/cards/golden-knight.png";
import hogRider from "../../../clashcrown/public/images/cards/hog-rider.png";
import iceSpirit from "../../../clashcrown/public/images/cards/ice-spirit.png";
import knight from "../../../clashcrown/public/images/cards/knight.png";
import megaKnight from "../../../clashcrown/public/images/cards/mega-knight.png";
import miner from "../../../clashcrown/public/images/cards/miner.png";
import musketeer from "../../../clashcrown/public/images/cards/musketeer.png";
import pekka from "../../../clashcrown/public/images/cards/pekka.png";
import royalGiant from "../../../clashcrown/public/images/cards/royal-giant.png";
import skeletons from "../../../clashcrown/public/images/cards/skeletons.png";
import theLog from "../../../clashcrown/public/images/cards/the-log.png";
import valkyrie from "../../../clashcrown/public/images/cards/valkyrie.png";
import clanBadge from "../../../clashcrown/public/images/clan-badges/16000004.png";
import shelly from "../../../brawlstats/public/assets/img/thumbnails/high/player_icon_shelly.png";
import bull from "../../../brawlstats/public/assets/img/thumbnails/high/player_icon_bull.png";
import jessie from "../../../brawlstats/public/assets/img/thumbnails/high/player_icon_jess.png";
import dynamike from "../../../brawlstats/public/assets/img/thumbnails/high/player_icon_mike.png";
import nita from "../../../brawlstats/public/assets/img/thumbnails/high/player_icon_nita.png";
import piper from "../../../brawlstats/public/assets/img/thumbnails/high/player_icon_piper.png";
import poco from "../../../brawlstats/public/assets/img/thumbnails/high/player_icon_poco.png";
import primo from "../../../brawlstats/public/assets/img/thumbnails/high/player_icon_primo.png";
import spike from "../../../brawlstats/public/assets/img/thumbnails/high/player_icon_spike.png";
import bo from "../../../brawlstats/public/assets/img/thumbnails/high/player_icon_bo.png";
import brock from "../../../brawlstats/public/assets/img/thumbnails/high/player_icon_brock.png";
import brawlAvatar from "../../../brawlstats/public/assets/img/thumbnails/high/player_icon_00.png";
import colt from "../../../brawlstats/public/assets/img/heroes/high/hero_icon_colt.png";
import crow from "../../../brawlstats/public/assets/img/heroes/high/hero_icon_crow.png";
import mortis from "../../../brawlstats/public/assets/img/heroes/high/hero_icon_mortis.png";

const routeApi = getRouteApi("/dev/ui");

// Router adapter: every internal site-ui link goes through TanStack Router.
// The gallery's sample hrefs point at other sites' paths, so they stay inert.
function GalleryLink({ href, onClick, ...props }: SiteUiLinkProps) {
  return (
    <a
      href={href}
      onClick={(event) => {
        onClick?.(event);
        event.preventDefault();
      }}
      {...props}
    />
  );
}

/* ----------------------------------------------------------------------------
 * Sample data
 * -------------------------------------------------------------------------- */

type Player = { rank: number; name: string; tag: string; trophies: number; winRate: number; group: string; trend: number[] };
type Battle = { id: string; result: "Win" | "Loss" | "Draw"; mode: string; opponent: string; delta: number; with: { name: string; icon: string }; when: string };
type MetaEntity = TierItem & { winRate: number; usage: number; tier: string };

type GameSample = {
  game: GameSiteId;
  title: string;
  tagline: string;
  searchPlaceholder: string;
  groupNoun: string;
  avatar: string;
  player: {
    name: string;
    tag: string;
    group: string;
    meta: string[];
    stats: StatCardProps[];
    tabs: string[];
  };
  leaderboard: Player[];
  battles: Battle[];
  deck: { name: string; icon: string; level: number }[];
  meta: MetaEntity[];
  metaNoun: string;
  featured: StatCardProps[];
  news: NewsArticle[];
  explore: { label: string; description: string; icon: ReactNode }[];
  filters: { label: string; options: string[] }[];
  liveCards: { title: string; value: string; detail: string; icon: string }[];
};

const names = ["Mohamed Light", "Ryley", "Morten", "LemonTree68", "Sergio Ramos", "Pompeyo", "Tag", "Surgical Goblin", "Mugi", "B-rad", "Boss CR", "Lucas"];
const clans = ["Tribe Gaming", "Team Queso", "SK Gaming", "Toy Soldiers", "Nova Esports", "Crazy Raccoon"];
function leaderboardRows(base: number, step: number, groups: readonly string[], prefix: string): Player[] {
  return names.slice(0, 10).map((name, index) => ({
    rank: index + 1,
    name,
    tag: `#${prefix}${(index * 7919 + 13).toString(36).toUpperCase().padStart(5, "Q")}`,
    trophies: base - index * step - (index % 3) * 17,
    winRate: 0.61 - index * 0.011 + (index % 2 ? 0.004 : 0),
    group: groups[index % groups.length]!,
    trend: Array.from({ length: 8 }, (_, point) => base - index * step - 80 + point * (10 + ((index + point) % 4) * 6)),
  }));
}

const clash: GameSample = {
  game: "clash-royale",
  title: "Clash Royale stats",
  tagline: "Track players, clans, decks and the live meta across every arena.",
  searchPlaceholder: "Player or clan #tag",
  groupNoun: "Clan",
  avatar: gameIcons["clash-royale"],
  player: {
    name: "juanq",
    tag: "#2PP0LYQ",
    group: "Toy Soldiers",
    meta: ["Legendary Arena", "King 15", "updated 2m ago"],
    stats: [
      { label: "Trophies", value: "7,412", delta: { value: "38", direction: "up", label: "38 trophies gained today" }, hint: "Season 90" },
      { label: "Best", value: "7,650", hint: "all time" },
      { label: "Win rate", value: "54.2%", hint: "last 25 battles" },
      { label: "Wins", value: "3,120", hint: "2,640 losses" },
      { label: "3-crowns", value: "1,044", hint: "33% of wins" },
      { label: "Cards", value: "121/121", hint: "28 at max" },
    ],
    tabs: ["Overview", "Battles", "Decks", "Upgrades", "History"],
  },
  leaderboard: leaderboardRows(9120, 41, clans, "2"),
  battles: [
    { id: "1", result: "Win", mode: "Ladder", opponent: "Morten", delta: 31, with: { name: "Hog 2.6", icon: hogRider }, when: "4m ago" },
    { id: "2", result: "Win", mode: "Ladder", opponent: "B-rad", delta: 29, with: { name: "Hog 2.6", icon: hogRider }, when: "9m ago" },
    { id: "3", result: "Loss", mode: "Ladder", opponent: "Mugi", delta: -27, with: { name: "Hog 2.6", icon: hogRider }, when: "15m ago" },
    { id: "4", result: "Win", mode: "Path of Legends", opponent: "Tag", delta: 0, with: { name: "Mega Knight", icon: megaKnight }, when: "1h ago" },
    { id: "5", result: "Draw", mode: "2v2", opponent: "Lucas", delta: 0, with: { name: "Golden Knight", icon: goldenKnight }, when: "2h ago" },
    { id: "6", result: "Win", mode: "Ladder", opponent: "Pompeyo", delta: 30, with: { name: "Hog 2.6", icon: hogRider }, when: "3h ago" },
    { id: "7", result: "Loss", mode: "Ladder", opponent: "Ryley", delta: -26, with: { name: "Hog 2.6", icon: hogRider }, when: "3h ago" },
    { id: "8", result: "Win", mode: "Clan War", opponent: "Sergio Ramos", delta: 0, with: { name: "Royal Giant", icon: royalGiant }, when: "5h ago" },
    { id: "9", result: "Win", mode: "Ladder", opponent: "LemonTree68", delta: 32, with: { name: "Hog 2.6", icon: hogRider }, when: "6h ago" },
    { id: "10", result: "Win", mode: "Ladder", opponent: "Surgical Goblin", delta: 28, with: { name: "Hog 2.6", icon: hogRider }, when: "7h ago" },
  ],
  deck: [
    { name: "Hog Rider", icon: hogRider, level: 15 },
    { name: "Musketeer", icon: musketeer, level: 15 },
    { name: "Cannon", icon: cannon, level: 14 },
    { name: "Ice Spirit", icon: iceSpirit, level: 15 },
    { name: "Skeletons", icon: skeletons, level: 15 },
    { name: "Fireball", icon: fireball, level: 14 },
    { name: "The Log", icon: theLog, level: 15 },
    { name: "Valkyrie", icon: valkyrie, level: 14 },
  ],
  meta: [
    { key: "hog", name: "Hog Rider", icon: hogRider, winRate: 0.552, usage: 0.214, tier: "S", href: "/cards/hog-rider" },
    { key: "aq", name: "Archer Queen", icon: archerQueen, winRate: 0.548, usage: 0.162, tier: "S", href: "/cards/archer-queen" },
    { key: "log", name: "The Log", icon: theLog, winRate: 0.531, usage: 0.312, tier: "A" },
    { key: "gk", name: "Golden Knight", icon: goldenKnight, winRate: 0.529, usage: 0.118, tier: "A" },
    { key: "fc", name: "Firecracker", icon: firecracker, winRate: 0.524, usage: 0.141, tier: "A" },
    { key: "miner", name: "Miner", icon: miner, winRate: 0.517, usage: 0.122, tier: "B" },
    { key: "mk", name: "Mega Knight", icon: megaKnight, winRate: 0.512, usage: 0.176, tier: "B" },
    { key: "valk", name: "Valkyrie", icon: valkyrie, winRate: 0.509, usage: 0.101, tier: "B" },
    { key: "knight", name: "Knight", icon: knight, winRate: 0.501, usage: 0.093, tier: "C" },
    { key: "rg", name: "Royal Giant", icon: royalGiant, winRate: 0.498, usage: 0.084, tier: "C" },
    { key: "giant", name: "Giant", icon: giant, winRate: 0.487, usage: 0.061, tier: "D" },
    { key: "pekka", name: "P.E.K.K.A", icon: pekka, winRate: 0.483, usage: 0.072, tier: "D" },
    { key: "barrel", name: "Goblin Barrel", icon: goblinBarrel, winRate: 0.492, usage: 0.097, tier: "C" },
  ],
  metaNoun: "Card",
  featured: [
    { label: "Top deck", value: "Hog 2.6", hint: "Hog · Musketeer · Cannon · Log" },
    { label: "Win rate", value: "55.2%", delta: { value: "1.4", direction: "up" }, hint: "top 1,000 ladder" },
    { label: "Usage", value: "21.4%", delta: { value: "0.6", direction: "down" }, hint: "7-day trend" },
  ],
  news: [
    { title: "Season 90: Evolved Archer Queen and the Sneaky Archers arrive", url: "https://supercell.com/en/games/clashroyale/blog/news/season-90", publishedAt: "2026-12-01T09:00:00Z", category: "Update" },
    { title: "Balance changes: Mega Knight jump damage down, Firecracker range up", url: "https://supercell.com/en/games/clashroyale/blog/news/balance-dec", publishedAt: "2026-11-28T09:00:00Z" },
    { title: "Clash Royale League World Finals: schedule and how to watch", url: "https://supercell.com/en/games/clashroyale/blog/news/crl-finals", publishedAt: "2026-11-24T09:00:00Z" },
  ],
  explore: [
    { label: "Cards", description: "Stats, levels and counters for all 121 cards", icon: <Layers size={16} /> },
    { label: "Decks", description: "Top ladder decks by win rate", icon: <Swords size={16} /> },
    { label: "Leaderboards", description: "Global and local top players", icon: <ListOrdered size={16} /> },
    { label: "Meta", description: "Tier list from 2M battles a day", icon: <Trophy size={16} /> },
    { label: "Clans", description: "Wars, donations and members", icon: <Compass size={16} /> },
    { label: "Tools", description: "Chest cycle and upgrade planner", icon: <Star size={16} /> },
  ],
  filters: [
    { label: "Region", options: ["Global", "Europe", "North America", "Latin America", "Asia"] },
    { label: "Season", options: ["Season 90", "Season 89", "Season 88"] },
    { label: "Mode", options: ["Path of Legends", "Ladder", "2v2"] },
  ],
  liveCards: [
    { title: "Top deck today", value: "Hog 2.6", detail: "55.2% win · 21.4% use", icon: hogRider },
    { title: "Rising card", value: "Firecracker", detail: "+3.1% win rate this week", icon: firecracker },
  ],
};

const brawl: GameSample = {
  game: "brawl-stars",
  title: "Brawl Stars stats",
  tagline: "Brawlers, maps, clubs and the meta for every mode, updated live.",
  searchPlaceholder: "Player or club #tag",
  groupNoun: "Club",
  avatar: brawlAvatar,
  player: {
    name: "Ronin",
    tag: "#9QPV2LYG",
    group: "Toyland Titans",
    meta: ["Mythic III ranked", "Level 212", "updated 4m ago"],
    stats: [
      { label: "Trophies", value: "48,215", delta: { value: "112", direction: "up", label: "112 trophies gained today" }, hint: "Toyland" },
      { label: "Highest", value: "49,002", hint: "all time" },
      { label: "3v3 wins", value: "21,480", hint: "62% of wins" },
      { label: "Solo wins", value: "3,214", hint: "Showdown" },
      { label: "Brawlers", value: "86/89", hint: "41 at power 11" },
      { label: "Prestige", value: "12", hint: "4 brawlers" },
    ],
    tabs: ["Overview", "Brawlers", "Battles", "History"],
  },
  leaderboard: leaderboardRows(98_420, 612, ["Toyland Titans", "ZETA DIVISION", "Tribe Gaming", "HMBLE", "SK Gaming"], "9"),
  battles: [
    { id: "1", result: "Win", mode: "Gem Grab", opponent: "Hard Rock Mine", delta: 9, with: { name: "Piper", icon: piper }, when: "6m ago" },
    { id: "2", result: "Win", mode: "Brawl Ball", opponent: "Super Beach", delta: 8, with: { name: "Bull", icon: bull }, when: "11m ago" },
    { id: "3", result: "Loss", mode: "Knockout", opponent: "Belle's Rock", delta: -6, with: { name: "Spike", icon: spike }, when: "18m ago" },
    { id: "4", result: "Win", mode: "Heist", opponent: "Safe Zone", delta: 10, with: { name: "Colt", icon: colt }, when: "40m ago" },
    { id: "5", result: "Win", mode: "Bounty", opponent: "Shooting Star", delta: 8, with: { name: "Spike", icon: spike }, when: "1h ago" },
    { id: "6", result: "Loss", mode: "Hot Zone", opponent: "Ring of Fire", delta: -5, with: { name: "Poco", icon: poco }, when: "2h ago" },
    { id: "7", result: "Win", mode: "Showdown", opponent: "Skull Creek", delta: 12, with: { name: "Shelly", icon: shelly }, when: "2h ago" },
    { id: "8", result: "Draw", mode: "Brawl Ball", opponent: "Center Stage", delta: 0, with: { name: "El Primo", icon: primo }, when: "3h ago" },
    { id: "9", result: "Win", mode: "Gem Grab", opponent: "Undermine", delta: 9, with: { name: "Piper", icon: piper }, when: "4h ago" },
    { id: "10", result: "Win", mode: "Knockout", opponent: "Goldarm Gulch", delta: 7, with: { name: "Brock", icon: brock }, when: "5h ago" },
  ],
  deck: [
    { name: "Piper", icon: piper, level: 11 },
    { name: "Spike", icon: spike, level: 11 },
    { name: "Bull", icon: bull, level: 11 },
    { name: "Colt", icon: colt, level: 10 },
    { name: "Poco", icon: poco, level: 11 },
    { name: "Bo", icon: bo, level: 11 },
    { name: "Brock", icon: brock, level: 10 },
    { name: "Mortis", icon: mortis, level: 9 },
  ],
  meta: [
    { key: "piper", name: "Piper", icon: piper, winRate: 0.571, usage: 0.142, tier: "S" },
    { key: "spike", name: "Spike", icon: spike, winRate: 0.566, usage: 0.118, tier: "S" },
    { key: "bo", name: "Bo", icon: bo, winRate: 0.558, usage: 0.097, tier: "A" },
    { key: "poco", name: "Poco", icon: poco, winRate: 0.552, usage: 0.088, tier: "A" },
    { key: "crow", name: "Crow", icon: crow, winRate: 0.547, usage: 0.074, tier: "A" },
    { key: "brock", name: "Brock", icon: brock, winRate: 0.538, usage: 0.069, tier: "B" },
    { key: "bull", name: "Bull", icon: bull, winRate: 0.534, usage: 0.081, tier: "B" },
    { key: "mortis", name: "Mortis", icon: mortis, winRate: 0.529, usage: 0.052, tier: "B" },
    { key: "colt", name: "Colt", icon: colt, winRate: 0.517, usage: 0.061, tier: "C" },
    { key: "nita", name: "Nita", icon: nita, winRate: 0.509, usage: 0.043, tier: "C" },
    { key: "jessie", name: "Jessie", icon: jessie, winRate: 0.502, usage: 0.039, tier: "C" },
    { key: "dynamike", name: "Dynamike", icon: dynamike, winRate: 0.488, usage: 0.035, tier: "D" },
    { key: "shelly", name: "Shelly", icon: shelly, winRate: 0.481, usage: 0.028, tier: "D" },
  ],
  metaNoun: "Brawler",
  featured: [
    { label: "Top brawler", value: "Piper", hint: "Bounty · Shooting Star" },
    { label: "Win rate", value: "57.1%", delta: { value: "2.0", direction: "up" }, hint: "Mythic+ ranked" },
    { label: "Pick rate", value: "14.2%", delta: { value: "0.3", direction: "flat" }, hint: "7-day trend" },
  ],
  news: [
    { title: "Brawlidays 2026: Toyland opens with Rey and Ruby", url: "https://supercell.com/en/games/brawlstars/blog/news/brawlidays-2026", publishedAt: "2026-12-02T09:00:00Z", category: "Event" },
    { title: "Balance changes: Piper reload slower, Bo super buffed", url: "https://supercell.com/en/games/brawlstars/blog/news/balance-dec", publishedAt: "2026-11-27T09:00:00Z" },
    { title: "Brawl Stars World Finals 2026 recap", url: "https://supercell.com/en/games/brawlstars/blog/news/world-finals", publishedAt: "2026-11-22T09:00:00Z" },
  ],
  explore: [
    { label: "Brawlers", description: "Win rates, builds and counters", icon: <Layers size={16} /> },
    { label: "Maps", description: "Best brawlers for every live map", icon: <Compass size={16} /> },
    { label: "Leaderboards", description: "Players and clubs worldwide", icon: <ListOrdered size={16} /> },
    { label: "Meta", description: "Ranked tier list by mode", icon: <Trophy size={16} /> },
    { label: "Clubs", description: "Members, trophies and activity", icon: <Swords size={16} /> },
    { label: "Events", description: "Rotation and upcoming modes", icon: <Star size={16} /> },
  ],
  filters: [
    { label: "Region", options: ["Global", "Europe", "North America", "Latin America", "Asia"] },
    { label: "Mode", options: ["All modes", "Gem Grab", "Brawl Ball", "Knockout", "Heist"] },
    { label: "Rank", options: ["Mythic+", "Diamond+", "All ranks"] },
  ],
  liveCards: [
    { title: "Best map now", value: "Shooting Star", detail: "Piper 61% · Brock 58%", icon: piper },
    { title: "Rising brawler", value: "Bo", detail: "+2.4% win rate this week", icon: bo },
  ],
};

const samples: Record<GameSiteId, GameSample> = { "clash-royale": clash, "brawl-stars": brawl };

/* ----------------------------------------------------------------------------
 * Gallery
 * -------------------------------------------------------------------------- */

export default function Gallery() {
  const search = routeApi.useSearch();
  const navigate = useNavigate({ from: "/dev/ui" });
  const game: GameId = search.game ?? "clash-royale";
  const sample = game === "hub" ? clash : samples[game];

  // Portalled layers (dialog, menu, select) render under <body>, so mirror the
  // skin onto <html> while the gallery is open.
  useEffect(() => {
    const root = document.documentElement;
    const previous = root.dataset.game;
    root.dataset.game = game;
    return () => {
      if (previous) root.dataset.game = previous;
    };
  }, [game]);

  const show = (section: Section) => !search.only || search.only === section;

  return (
    <SiteUiLinkProvider component={GalleryLink}>
      <div data-game={game} style={{ display: "flex", flexDirection: "column", gap: 48 }}>
        {!search.only ? (
          <Page as="header" className="sc-page-header">
            <div>
              <p className="sc-eyebrow">@statsconnect/site-ui</p>
              <h1 className="sc-page-header__title">Network Shell gallery</h1>
              <p style={{ color: "var(--sc-fg-2)" }}>Primitives, patterns and templates with sample data. Switch the Game Skin:</p>
            </div>
            <div role="group" aria-label="Game Skin" style={{ display: "flex", gap: 8 }}>
              {gameIds.map((id) => (
                <Button key={id} size="sm" variant="secondary" aria-pressed={id === game} onClick={() => void navigate({ search: (prev) => ({ ...prev, game: id }) })}>
                  {id}
                </Button>
              ))}
            </div>
          </Page>
        ) : null}

        {show("profile") ? <ProfileDemo sample={sample} /> : null}
        {show("ranking") ? <RankingDemo sample={sample} /> : null}
        {show("landing") ? <LandingDemo sample={sample} /> : null}
        {show("hub") ? <HubDemo /> : null}
        {show("patterns") ? <PatternsDemo sample={sample} /> : null}
        {show("primitives") ? <PrimitivesDemo sample={sample} /> : null}
        {show("states") ? <StatesDemo sample={sample} /> : null}
        {show("frame") ? <FrameDemo /> : null}

        {!search.only ? (
          <Page as="p" className="sc-caption">
            Sections: {sections.map((section) => (
              <Link key={section} to="/dev/ui" search={{ game, only: section }} style={{ marginRight: 8, color: "var(--sc-fg-2)" }}>
                {section}
              </Link>
            ))}
          </Page>
        ) : null}
      </div>
    </SiteUiLinkProvider>
  );
}

/** `contained` wraps loose demos in a Page; templates bring their own. */
function DemoSection({ id, title, note, contained, children }: { id: string; title: string; note?: string; contained?: boolean; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
      <Page>
        <SectionHeader title={title} id={`${id}-title`} action={note ? <span className="sc-caption">{note}</span> : undefined} />
      </Page>
      {contained ? <Page className="sc-stack">{children}</Page> : children}
    </section>
  );
}

function SearchSlot({ placeholder, size = "md" }: { placeholder: string; size?: "md" | "sm" }) {
  return (
    <Input
      size={size}
      type="search"
      aria-label={placeholder}
      placeholder={placeholder}
      icon={<Search />}
      end={<kbd className="sc-kbd">⌘K</kbd>}
    />
  );
}

function profileActions() {
  return {
    trackAction: (
      <Button variant="primary" icon={<Star />}>
        Track
      </Button>
    ),
    refreshAction: (
      <Button variant="secondary" icon={<RefreshCw />}>
        Refresh
      </Button>
    ),
    shareAction: <Button variant="secondary" size="icon" icon={<Share2 />} aria-label="Share profile" />,
  };
}

function battleColumns(sample: GameSample): DataTableColumn<Battle>[] {
  return [
    {
      key: "result",
      header: "Result",
      role: "text",
      width: "84px",
      cell: (battle) => <Badge tone={battle.result === "Win" ? "positive" : battle.result === "Loss" ? "negative" : "neutral"}>{battle.result}</Badge>,
    },
    { key: "with", header: sample.game === "brawl-stars" ? "Brawler" : "Deck", role: "entity", cell: (battle) => <Entity name={battle.with.name} icon={battle.with.icon} sub={battle.mode} /> },
    {
      key: "delta",
      header: "Trophies",
      role: "metric",
      width: "120px",
      sortValue: (battle) => battle.delta,
      cell: (battle) =>
        battle.delta === 0 ? (
          <span className="sc-muted">—</span>
        ) : (
          <span style={{ color: battle.delta > 0 ? "var(--sc-positive)" : "var(--sc-negative)", fontWeight: 600 }}>
            {battle.delta > 0 ? "+" : "−"}
            {Math.abs(battle.delta)}
          </span>
        ),
    },
    { key: "opponent", header: sample.game === "brawl-stars" ? "Map" : "Opponent", role: "text", cell: (battle) => battle.opponent },
    { key: "when", header: "When", role: "text", width: "92px", align: "end", cell: (battle) => <span className="sc-caption">{battle.when}</span> },
  ];
}

function ProfileDemo({ sample }: { sample: GameSample }) {
  const { player } = sample;
  const wins = sample.battles.filter((battle) => battle.result === "Win").length;
  return (
    <DemoSection id="profile" title="Template · ProfilePage" note="PlayerHeader + tabs, last ten battles, current deck">
      <ProfilePage
        header={{
          name: player.name,
          tag: player.tag,
          avatar: sample.avatar,
          game: sample.game,
          group: { name: player.group, href: "/clans/2PP0LYQ", icon: sample.game === "clash-royale" ? clanBadge : undefined },
          meta: player.meta,
          stats: player.stats,
          tabs: player.tabs.map((label, index) => ({ label, href: `/players/${player.tag.slice(1)}/${label.toLowerCase()}`, active: index === 0 })),
          badges: <Badge tone="accent">Tracked</Badge>,
          ...profileActions(),
        }}
        aside={
          <>
            <Card>
              <CardHeader title={sample.game === "brawl-stars" ? "Top brawlers" : "Current deck"} action={<span className="sc-num">avg 3.6 elixir</span>} level={2} />
              <CardBody>
                <ul style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 8, margin: 0, padding: 0, listStyle: "none" }}>
                  {sample.deck.map((card) => (
                    <li key={card.name} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
                      <img src={card.icon} alt="" width={56} height={64} style={{ width: "100%", height: 64, objectFit: "contain" }} />
                      <span className="sc-caption" style={{ color: "var(--sc-fg-2)" }}>
                        {card.name}
                      </span>
                      <span className="sc-caption">Lv {card.level}</span>
                    </li>
                  ))}
                </ul>
              </CardBody>
            </Card>
            <Card>
              <CardHeader title="Last 25" level={2} />
              <CardBody>
                <StatGrid columns={2}>
                  <StatCard label="Win rate" value="56%" delta={{ value: "4", direction: "up" }} />
                  <StatCard label="Net" value="+148" />
                </StatGrid>
                <div style={{ marginTop: 12 }}>
                  <Sparkline values={[7270, 7301, 7288, 7319, 7350, 7322, 7380, 7412]} label="Trophies rising over the last 25 battles" width={272} height={40} />
                </div>
              </CardBody>
            </Card>
          </>
        }
      >
        <Card flush>
          <CardHeader title="Last ten battles" action={<span className="sc-num">{wins}W · {sample.battles.length - wins}L</span>} level={2} />
          <DataTable caption="Last ten battles" columns={battleColumns(sample)} rows={sample.battles} getRowKey={(battle) => battle.id} stickyHeader={false} />
        </Card>
      </ProfilePage>
    </DemoSection>
  );
}

function leaderboardMetrics(): LeaderboardMetric<Player>[] {
  return [
    { key: "trophies", header: "Trophies", value: (row) => row.trophies, primary: true },
    { key: "winRate", header: "Win %", value: (row) => row.winRate, rate: "win", format: (value) => `${(value * 100).toFixed(1)}%` },
  ];
}

function RankingDemo({ sample }: { sample: GameSample }) {
  const [region, setRegion] = useState(sample.filters[0]!.options[0]!);
  const [query, setQuery] = useState("");
  const rows = useMemo(() => sample.leaderboard.filter((row) => row.name.toLowerCase().includes(query.toLowerCase())), [query, sample]);
  return (
    <DemoSection id="ranking" title="Template · RankingPage" note="Tabs, FilterBar, LeaderboardTable (podium, rate bars, mobile collapse)">
      <RankingPage
        title="Leaderboards"
        updated="updated 5m ago"
        tabs={[
          { label: "Players", href: "/leaderboards/players", active: true },
          { label: sample.groupNoun === "Clan" ? "Clans" : "Clubs", href: "/leaderboards/groups" },
          { label: sample.game === "brawl-stars" ? "Brawlers" : "Path of Legends", href: "/leaderboards/special" },
        ]}
        filters={
          <FilterBar
            filters={sample.filters.map((filter, index) => (
              <Select
                key={filter.label}
                size="sm"
                label={filter.label}
                options={filter.options.map((option) => ({ value: option, label: option }))}
                {...(index === 0 ? { value: region, onValueChange: setRegion } : { defaultValue: filter.options[0] })}
              />
            ))}
            search={<Input size="sm" type="search" aria-label="Filter rows" placeholder="Filter rows" icon={<Search />} value={query} onChange={(event) => setQuery(event.target.value)} />}
          />
        }
      >
        <LeaderboardTable
          caption={`Top players, ${region}`}
          rows={rows}
          getRowKey={(row) => row.tag}
          getRank={(row) => row.rank}
          entityHeader="Player"
          entity={(row) => ({ name: row.name, sub: row.tag, href: `/players/${row.tag.slice(1)}`, icon: gameIcons[sample.game] })}
          metrics={leaderboardMetrics()}
          extraColumns={[
            { key: "group", header: sample.groupNoun, role: "text", cell: (row) => <span style={{ color: "var(--sc-fg-2)" }}>{row.group}</span> },
            { key: "trend", header: "Trend", role: "text", width: "96px", align: "end", cell: (row) => <Sparkline values={row.trend} /> },
          ]}
          defaultSort={{ key: "rank", direction: "ascending" }}
        />
      </RankingPage>
    </DemoSection>
  );
}

function LandingDemo({ sample }: { sample: GameSample }) {
  return (
    <DemoSection id="landing" title="Template · GameLanding" note="GameHero (art slot, scrim, season label), featured meta, HeroNews, Explore">
      <GameLanding
        hero={{
          title: sample.title,
          tagline: sample.tagline,
          search: <SearchSlot placeholder={sample.searchPlaceholder} />,
          searchContexts: [
            { label: "Players", active: true },
            { label: sample.groupNoun === "Clan" ? "Clans" : "Clubs" },
          ],
          recent: [
            { label: "juanq", href: "/players/2PP0LYQ", icon: gameIcons[sample.game] },
            { label: sample.player.group, href: "/clans/Q8Y", icon: sample.game === "clash-royale" ? clanBadge : undefined },
          ],
          featured: (
            <Card>
              <CardHeader title="Featured meta" action="7 days" level={2} />
              <CardBody>
                <StatGrid columns={3}>
                  {sample.featured.map((stat) => (
                    <StatCard key={String(stat.label)} {...stat} />
                  ))}
                </StatGrid>
              </CardBody>
            </Card>
          ),
          news: <HeroNews label={`Latest ${sample.game === "brawl-stars" ? "Brawl Stars" : "Clash Royale"} news`} articles={sample.news.map((article, index) => (index === 0 ? { ...article, imageUrl: seasonArt[sample.game].scene } : article))} moreHref="/news" />,
        }}
        explore={sample.explore.map((link) => ({ ...link, href: `/${link.label.toLowerCase()}` }))}
      />
    </DemoSection>
  );
}

function HubDemo() {
  return (
    <DemoSection id="hub" title="Template · HubHome" note="Hub hero <picture>, tracked chips, uniform game tiles under their own data-game">
      <div data-game="hub">
        <HubHome
          title="One hub for your game stats"
          tagline="Search any player, clan or club, then follow them across every game."
          search={<SearchSlot placeholder="Search any player, clan or club" />}
          heroArt={{ wide: seasonArt.hub["hero-wide"], mobile: seasonArt.hub["hero-mobile"] }}
          tracked={[
            { label: "juanq", href: "https://cr.statsconnect.app/players/2PP0LYQ", game: "clash-royale", icon: gameIcons["clash-royale"], gameLabel: "CR" },
            { label: "Ronin", href: "https://bs.statsconnect.app/players/9QPV2LYG", game: "brawl-stars", icon: gameIcons["brawl-stars"], gameLabel: "BS" },
          ]}
          connect={{ label: "Connect a profile", href: "/connect" }}
          games={gameSites.map((site) => ({
            game: site.id,
            label: site.label,
            href: site.origin,
            icon: gameIcons[site.id],
            links: site.id === "clash-royale"
              ? [{ label: "Players", href: `${site.origin}/players` }, { label: "Meta", href: `${site.origin}/meta` }, { label: "Decks", href: `${site.origin}/decks` }]
              : [{ label: "Players", href: `${site.origin}/players` }, { label: "Maps", href: `${site.origin}/maps` }, { label: "Meta", href: `${site.origin}/meta` }],
          }))}
          placeholderTile={<span className="sc-caption">Next game</span>}
          yourProfiles={[clash, brawl].map((sample) => (
            <div key={sample.game} data-game={sample.game}>
              <PlayerHeader
                compact
                name={sample.player.name}
                tag={sample.player.tag}
                avatar={sample.avatar}
                game={sample.game}
                group={{ name: sample.player.group }}
                meta={[sample.player.meta[2]!]}
                stats={sample.player.stats.slice(0, 3)}
                href={`/players/${sample.player.tag.slice(1)}`}
                trackAction={<Button size="sm" variant="secondary" aria-pressed="true" icon={<Star />}>Tracked</Button>}
              />
            </div>
          ))}
          live={
            <>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }}>
                {[clash, brawl].map((sample) => {
                  const card = sample.liveCards[0]!;
                  return (
                    <Card key={sample.game} data-game={sample.game}>
                      <CardHeader eyebrow={sample.game === "brawl-stars" ? "Brawl Stars" : "Clash Royale"} title={card.title} level={3} />
                      <CardBody>
                        <Entity name={card.value} icon={card.icon} sub={card.detail} />
                      </CardBody>
                    </Card>
                  );
                })}
              </div>
              <HeroNews label="Network news" heading="News" layout="list" limit={4} articles={[...clash.news.slice(0, 2), ...brawl.news.slice(0, 2)].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))} />
            </>
          }
        />
      </div>
    </DemoSection>
  );
}

function PatternsDemo({ sample }: { sample: GameSample }) {
  const tierItems = sample.meta.map((entity) => ({ ...entity, meta: `${(entity.winRate * 100).toFixed(1)}%` }));
  const usageMax = Math.max(...sample.meta.map((entity) => entity.usage));
  const metaColumns: DataTableColumn<MetaEntity>[] = [
    { key: "name", header: sample.metaNoun, role: "entity", sortValue: (entity) => String(entity.name), cell: (entity) => <Entity name={entity.name} icon={entity.icon} sub={`${entity.tier} tier`} /> },
    { key: "winRate", header: "Win %", role: "metric", width: "128px", primary: true, sortValue: (entity) => entity.winRate, cell: (entity) => <RateBar value={entity.winRate}>{(entity.winRate * 100).toFixed(1)}%</RateBar> },
    { key: "usage", header: "Usage", role: "metric", width: "128px", sortValue: (entity) => entity.usage, cell: (entity) => <RateBar value={entity.usage} kind="usage" max={usageMax}>{(entity.usage * 100).toFixed(1)}%</RateBar> },
    { key: "tier", header: "Tier", role: "text", width: "72px", align: "center", sortValue: (entity) => "SABCD".indexOf(entity.tier), cell: (entity) => <Badge tone={entity.tier === "S" ? "warning" : entity.tier === "A" ? "positive" : "neutral"}>{entity.tier}</Badge> },
  ];
  return (
    <DemoSection contained id="patterns" title="Patterns" note="PlayerHeader (compact), MetaTierList, meta DataTable, HeroNews states, FilterBar">
      <TierList label={`${sample.metaNoun} tier list`} items={tierItems} getTier={(item) => item.tier} />
      <DataTable caption={`${sample.metaNoun} meta`} columns={metaColumns} rows={sample.meta.slice(0, 6)} getRowKey={(entity) => entity.key} defaultSort={{ key: "winRate", direction: "descending" }} stickyHeader={false} />
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 300px), 1fr))", gap: 16 }}>
        <PlayerHeader compact name={sample.player.name} tag={sample.player.tag} avatar={sample.avatar} game={sample.game} group={{ name: sample.player.group }} stats={sample.player.stats.slice(0, 3)} />
        <HeroNews label="News loading" articles={[]} loading />
        <HeroNews label="News list" layout="list" articles={sample.news} />
      </div>
      <FilterBar
        filters={
          <>
            <Select size="sm" label="Mode" options={sample.filters[1]!.options.map((value) => ({ value, label: value }))} defaultValue={sample.filters[1]!.options[0]} />
            <Button size="sm" variant="ghost">Reset</Button>
          </>
        }
        search={<Input size="sm" type="search" aria-label="Filter" placeholder="Filter" icon={<Search />} />}
        actions={<Button size="sm" variant="secondary">Export</Button>}
      />
    </DemoSection>
  );
}

function PrimitivesDemo({ sample }: { sample: GameSample }) {
  const [open, setOpen] = useState(false);
  const [density, setDensity] = useState("compact");
  const [showStale, setShowStale] = useState(true);
  return (
    <DemoSection contained id="primitives" title="Primitives">
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 380px), 1fr))", gap: 16 }}>
        <Card>
          <CardHeader title="Button" level={3} />
          <CardBody style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
            <Button variant="primary" icon={<Star />}>Track</Button>
            <Button variant="secondary" icon={<RefreshCw />}>Refresh</Button>
            <Button variant="secondary" aria-pressed="true" icon={<Star />}>Tracked</Button>
            <Button variant="ghost">Ghost</Button>
            <Button variant="danger">Untrack</Button>
            <Button variant="secondary" disabled>Disabled</Button>
            <Button variant="primary" size="sm">Small</Button>
            <Button variant="secondary" size="sm">Small</Button>
            <Button variant="secondary" size="icon" aria-label="Share" icon={<Share2 />} />
            <Button variant="ghost" size="icon-sm" aria-label="Refresh" icon={<RefreshCw />} />
            <Button href="/players" variant="secondary">Link button</Button>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Badge · chip · entity" level={3} />
          <CardBody style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              <Badge>Neutral</Badge>
              <Badge tone="accent">Tracked</Badge>
              <Badge tone="positive">Win</Badge>
              <Badge tone="negative">Loss</Badge>
              <Badge tone="warning">Stale</Badge>
              <Badge tone="info">New</Badge>
              <Badge tone="positive" pill>+38</Badge>
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {sample.meta.slice(0, 3).map((entity) => (
                <EntityChip key={entity.key} name={entity.name} icon={entity.icon} meta={`${(entity.winRate * 100).toFixed(1)}%`} href="/x" />
              ))}
            </div>
            <Entity name={sample.player.name} sub={sample.player.tag} icon={gameIcons[sample.game]} href="/players/x" />
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Input · Select · Menu · Dialog" level={3} />
          <CardBody style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <SearchSlot placeholder={sample.searchPlaceholder} />
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              <Select label="Region" options={sample.filters[0]!.options.map((value) => ({ value, label: value }))} defaultValue={sample.filters[0]!.options[0]} />
              <Menu>
                <MenuTrigger className="sc-btn sc-btn--secondary">
                  Options <ChevronDown size={14} aria-hidden="true" />
                </MenuTrigger>
                <MenuContent>
                  <MenuGroup label="Profile">
                    <MenuItem>Copy tag</MenuItem>
                    <MenuItem>Open in game</MenuItem>
                  </MenuGroup>
                  <MenuSeparator />
                  <MenuGroup label="Density">
                    <MenuRadioGroup value={density} onValueChange={setDensity}>
                      <MenuRadioItem value="compact">Compact</MenuRadioItem>
                      <MenuRadioItem value="comfortable">Comfortable</MenuRadioItem>
                    </MenuRadioGroup>
                  </MenuGroup>
                  <MenuSeparator />
                  <MenuCheckboxItem checked={showStale} onCheckedChange={setShowStale}>Show stale data</MenuCheckboxItem>
                  <MenuItem tone="danger">Untrack</MenuItem>
                </MenuContent>
              </Menu>
              <Dialog open={open} onOpenChange={setOpen}>
                <DialogTrigger className="sc-btn sc-btn--primary">Open dialog</DialogTrigger>
                <DialogContent
                  title="Track this profile?"
                  description="Tracked profiles appear on the Hub and refresh automatically."
                  footer={
                    <>
                      <DialogClose className="sc-btn sc-btn--ghost">Cancel</DialogClose>
                      <Button variant="primary" onClick={() => setOpen(false)}>Track</Button>
                    </>
                  }
                >
                  <Entity name={sample.player.name} sub={sample.player.tag} icon={gameIcons[sample.game]} />
                </DialogContent>
              </Dialog>
            </div>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Tabs (in-page) · TabNav (routes)" level={3} />
          <CardBody style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <Tabs defaultValue="overview">
              <TabsList aria-label="Example tabs">
                <TabsTab value="overview">Overview</TabsTab>
                <TabsTab value="battles">Battles</TabsTab>
                <TabsTab value="decks">Decks</TabsTab>
                <TabsTab value="locked" disabled>Locked</TabsTab>
              </TabsList>
              <TabsPanel value="overview">Arrow keys move between tabs; Home/End jump.</TabsPanel>
              <TabsPanel value="battles">Battles panel</TabsPanel>
              <TabsPanel value="decks">Decks panel</TabsPanel>
            </Tabs>
            <TabNav label="Example route tabs" items={[{ label: "Players", href: "/a", active: true, count: "1,000" }, { label: "Clans", href: "/b" }, { label: "Local", href: "/c" }]} />
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="StatCard · RateBar · Sparkline" level={3} />
          <CardBody style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <StatCard size="xl" label="Trophies" value="7,412" delta={{ value: "38", direction: "up", label: "38 gained today" }} hint="stat-xl: hero stats" />
            <StatGrid columns={2}>
              <StatCard label="Win rate" value="54.2%" delta={{ value: "1.1", direction: "down" }} hint="last 25" />
              <StatCard label="Level" value="15" icon={<Trophy />} />
            </StatGrid>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 8, alignItems: "center" }}>
              <RateBar value={0.612}>61.2%</RateBar>
              <RateBar value={0.47}>47.0%</RateBar>
              <RateBar value={0.08} kind="usage" max={0.12}>8.0%</RateBar>
            </div>
            <div style={{ display: "flex", gap: 16, alignItems: "center" }}>
              <Sparkline values={[3, 5, 4, 7, 6, 9, 8, 11]} label="Rising" />
              <Sparkline values={[9, 8, 8, 6, 7, 5, 4, 3]} tone="negative" label="Falling" />
              <Sparkline values={[5, 6, 5, 6, 5, 6, 5, 6]} tone="muted" />
            </div>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Skeleton · Separator · Card variants" level={3} />
          <CardBody style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
              <Skeleton shape="circle" />
              <div style={{ flex: 1 }}>
                <SkeletonText lines={2} />
              </div>
            </div>
            <Separator />
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <Card variant="nested">
                <CardBody>Nested (elevation 2)</CardBody>
              </Card>
              <Card variant="dashed">
                <CardBody>Dashed slot</CardBody>
              </Card>
            </div>
          </CardBody>
        </Card>
      </div>
      <DataTable
        caption="Empty and loading states"
        showCaption
        columns={battleColumns(sample)}
        rows={[]}
        getRowKey={(battle) => battle.id}
        empty="No battles in the last 24 hours."
        stickyHeader={false}
      />
      <DataTable caption="Loading" columns={battleColumns(sample)} rows={[]} getRowKey={(battle) => battle.id} loading loadingRows={3} stickyHeader={false} />
    </DemoSection>
  );
}

/* Real player names as they appear in battle logs: CJK, emoji, RTL, decorated. */
const longNames = ["『火ITIES🥀』", "ᴸᴱᴳᴱᴺᴰ ᵏⁱⁿᵍ 👑 Ryuu", "محمد الأسطورة", "超级无敌战神小明同学", "xXx_TheVeryLongPlayerNameThatNeverEnds_xXx"];

function StatesDemo({ sample }: { sample: GameSample }) {
  const [chip, setChip] = useState("hog");
  const bigStats: StatCardProps[] = [
    { label: "Trophies", value: "14,000", delta: { value: "1,204", direction: "up" }, hint: "best 14,000" },
    { label: "3-crown wins", value: "12,345", hint: "41% of wins" },
    { label: "Cards found", value: "121/121", hint: "all cards" },
    { label: "Win rate", value: "54.2%", hint: "last 25 battles" },
    { label: "Total donations", value: "1,204,511", hint: "lifetime" },
    { label: "Challenge max wins", value: "20", hint: "Grand Challenge" },
  ];
  return (
    <DemoSection contained id="states" title="States" note="Disabled, pressed, loading, empty, error, long content and very large numbers">
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 380px), 1fr))", gap: 16 }}>
        <Card>
          <CardHeader title="Disabled controls" level={3} />
          <CardBody style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
              <Button variant="primary" icon={<Star />} disabled>Copy to game</Button>
              <Button variant="secondary" icon={<RefreshCw />} disabled>Refresh</Button>
              <Button variant="ghost" disabled>Ghost</Button>
              <Button variant="danger" disabled>Untrack</Button>
              <Button variant="primary" size="sm" disabled>Small</Button>
              <Button variant="secondary" size="icon" aria-label="Share" icon={<Share2 />} disabled />
              <Button href="/players" variant="primary" aria-disabled="true">Link, aria-disabled</Button>
            </div>
            <Input type="search" aria-label="Disabled search" placeholder="Search is unavailable" icon={<Search />} disabled />
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
              <Select label="Region" options={sample.filters[0]!.options.map((value) => ({ value, label: value }))} defaultValue={sample.filters[0]!.options[0]} disabled />
            </div>
            <Tabs defaultValue="a">
              <TabsList aria-label="Tabs with a disabled tab">
                <TabsTab value="a">Overview</TabsTab>
                <TabsTab value="b">Battles</TabsTab>
                <TabsTab value="c" disabled>Locked</TabsTab>
              </TabsList>
            </Tabs>
            <div>
            <Menu>
              <MenuTrigger className="sc-btn sc-btn--secondary">
                Menu with a disabled item <ChevronDown size={14} aria-hidden="true" />
              </MenuTrigger>
              <MenuContent>
                <MenuItem>Copy tag</MenuItem>
                <MenuItem disabled>Open in game (offline)</MenuItem>
                <MenuItem tone="danger">Untrack</MenuItem>
              </MenuContent>
            </Menu>
            </div>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Pressed and selected" level={3} />
          <CardBody style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
              <Button variant="secondary" aria-pressed="true" icon={<Star />}>Tracked</Button>
              <Button variant="secondary" aria-pressed="false" icon={<Star />}>Track</Button>
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {sample.meta.slice(0, 4).map((entity) => (
                <EntityChip key={entity.key} name={entity.name} icon={entity.icon} meta={`${(entity.winRate * 100).toFixed(1)}%`} onSelect={() => setChip(entity.key)} pressed={chip === entity.key} />
              ))}
            </div>
            <Notice tone="negative" title="Couldn't load battles" role="alert" action={<Button size="sm" variant="secondary" icon={<RefreshCw />}>Retry</Button>}>
              The game API timed out. Your last saved data is shown below.
            </Notice>
            <Notice tone="warning" title="Data is 3 days old">Refresh this profile to fetch the latest battles.</Notice>
            <Notice tone="positive">Profile saved to your Hub.</Notice>
          </CardBody>
        </Card>
      </div>

      <div>
      <SectionHeader title="StatGrid · six stats, very large numbers" />
      <StatGrid>
        {bigStats.map((stat) => (
          <StatCard key={String(stat.label)} {...stat} />
        ))}
      </StatGrid>
      </div>
      <div>
      <SectionHeader title="StatGrid · three stats in a narrow card" />
      <div style={{ maxWidth: 420 }}>
        <Card>
          <CardHeader title="Live game data" level={3} />
          <CardBody>
            <StatGrid columns={3}>
              <StatCard label="Top player" value="8,249,369" hint="ᴸᴱᴳᴱᴺᴰ ᵏⁱⁿᵍ 👑 Ryuu" />
              <StatCard label="Top club" value="1,904,226" hint="Tribe Gaming" />
              <StatCard label="Active events" value="12" hint="Newest: Brawl Ball" />
            </StatGrid>
          </CardBody>
        </Card>
      </div>
      </div>

      <div>
      <SectionHeader title="Long names" />
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 300px), 1fr))", alignItems: "start", gap: 16 }}>
        <PlayerHeader compact name={longNames[0]} tag="#29C8PULJ9" avatar={sample.avatar} game={sample.game} group={{ name: "7 Dwarves 🏰 Esports" }} meta={["updated just now"]} stats={sample.player.stats.slice(0, 3)} />
        <Card>
          <CardHeader title="Entities" level={3} />
          <CardBody style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {longNames.map((name) => (
              <Entity key={name} name={name} sub="#2PP0LYQ" icon={gameIcons[sample.game]} href="/players/x" />
            ))}
          </CardBody>
        </Card>
      </div>
      <div style={{ marginTop: 16 }}>
      <PlayerHeader
        name={longNames[4]}
        tag="#9QPV2LYG"
        avatar={undefined}
        game={sample.game}
        group={{ name: longNames[2]! }}
        meta={["Legendary Arena", "King 15", "updated 2m ago"]}
        stats={bigStats}
        badges={<Badge tone="warning">Stale</Badge>}
        {...profileActions()}
      />
      </div>
      </div>

      <div>
      <SectionHeader title="Loading and empty" />
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 300px), 1fr))", gap: 16 }}>
        <HeroNews label="News loading" articles={[]} loading />
        <EmptyState icon={<Swords />} title="No battles yet" detail="Play a match and refresh this profile to see it here." action={<Button variant="secondary" size="sm" icon={<RefreshCw />}>Refresh</Button>} />
        <EmptyState compact title="Nothing tracked" detail="Track a profile to follow it across games." />
      </div>
      </div>
    </DemoSection>
  );
}

function FrameDemo() {
  return (
    <DemoSection contained id="frame" title="Template · SiteFrame" note="Site Navigation slot (from @statsconnect/site-nav), main, footer; Page = 1280px with 16/24/32 gutters">
      <div style={{ border: "1px dashed var(--sc-line-2)", borderRadius: 12, overflow: "clip" }}>
        <SiteFrame
          mainId="gallery-frame-main"
          nav={<div style={{ height: 88, display: "grid", placeItems: "center", borderBottom: "1px solid var(--sc-line-1)", color: "var(--sc-fg-3)" }}>Site Navigation slot</div>}
          footer={<div style={{ padding: 16, borderTop: "1px solid var(--sc-line-1)", color: "var(--sc-fg-3)" }} className="sc-caption">Footer slot</div>}
        >
          <div className="sc-page" style={{ outline: "1px dashed var(--sc-line-2)" }}>
            <div style={{ height: 80, display: "grid", placeItems: "center", color: "var(--sc-fg-3)" }}>Page content (max 1280px)</div>
          </div>
        </SiteFrame>
      </div>
    </DemoSection>
  );
}
