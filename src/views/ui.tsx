import type { Child, FC, PropsWithChildren } from "hono/jsx";
import { cardArt, type Card, type Variant } from "../clash.ts";
import type { Game } from "../env.ts";
import type { TrophyPoint } from "../store.ts";

const whole = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
export const num = (value: number) => whole.format(value);
export const pct = (wins: number, uses: number) => (uses ? `${((wins / uses) * 100).toFixed(1)}%` : "–");
export const signed = (value: number) => (value > 0 ? `+${value}` : String(value).replace("-", "−"));

export function ago(time: number, now = Date.now()): string {
  const minutes = Math.round((now - time) / 60_000);
  if (!time) return "";
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  if (minutes < 48 * 60) return `${Math.round(minutes / 60)}h ago`;
  return `${Math.round(minutes / 1_440)}d ago`;
}

export const GAMES: Record<Game, { label: string; group: string; nav: [string, string][] }> = {
  "clash-royale": {
    label: "Clash Royale",
    group: "clan",
    nav: [["", "Overview"], ["/decks", "Decks"], ["/cards", "Cards"], ["/leaderboards", "Leaderboards"]],
  },
  "brawl-stars": {
    label: "Brawl Stars",
    group: "club",
    nav: [["", "Overview"], ["/brawlers", "Brawlers"], ["/leaderboards", "Leaderboards"]],
  },
};

/** Generated sticker art, in the order it is slapped onto each game's page. */
export const STICKERS: Record<Game, string[]> = {
  "clash-royale": ["tower", "chest", "swords", "potion", "crown", "bomb"],
  "brawl-stars": ["trophy", "cactus", "gems", "ball", "boombox"],
};

export const Sticker: FC<{ name: string; size: number; class?: string }> = ({ name, size, class: extra }) => (
  <img class={`stk ${extra ?? ""}`} src={`/art/${name}.webp`} alt="" width={size} height={size} />
);

export const SearchField: FC<{ id: string; value?: string }> = ({ id, value }) => (
  <div class="field">
    <label class="sr" for={id}>Player tag or name</label>
    <input
      id={id} type="search" name="q" value={value} required maxlength={40} placeholder="Player tag or name"
      autocomplete="off" autocapitalize="off" spellcheck={false}
    />
    <button type="submit">Search</button>
  </div>
);

export const GameSearch: FC<{ game: Game; id: string; class?: string }> = ({ game, id, class: extra }) => (
  <form class={extra} action="/search" role="search">
    <input type="hidden" name="game" value={game} />
    <SearchField id={id} />
  </form>
);

export const Section: FC<PropsWithChildren<{ title: string; note?: Child }>> = ({ title, note, children }) => (
  <section class="section">
    <header>
      <h2>{title}</h2>
      {note ? <p>{note}</p> : null}
    </header>
    {children}
  </section>
);

export const Stats: FC<{ items: ([string, Child] | [string, Child, Child] | null)[] }> = ({ items }) => (
  <dl class="stats">
    {items.filter((item) => item !== null).map(([label, value, note]) => (
      <div>
        <dt>{label}</dt>
        <dd>{value}</dd>
        {note ? <dd class="note">{note}</dd> : null}
      </div>
    ))}
  </dl>
);

export const Empty: FC<PropsWithChildren> = ({ children }) => <p class="empty">{children}</p>;

/** Win rate with a bar centred on 50%, where the length shows the distance from even. */
export const WinRate: FC<{ wins: number; uses: number }> = ({ wins, uses }) => {
  const rate = uses ? wins / uses : 0.5;
  const width = Math.min(Math.abs(rate - 0.5) * 250, 50).toFixed(1);
  return (
    <span class="rate">
      <b>{pct(wins, uses)}</b>
      <i aria-hidden="true"><s class={rate >= 0.5 ? "up" : "down"} style={`width:${width}%`} /></i>
    </span>
  );
};

/** Oldest battle first, so the strip reads left to right like time. */
export const FormStrip: FC<{ outcomes: ("win" | "loss" | "draw" | null)[] }> = ({ outcomes }) => {
  const wins = outcomes.filter((o) => o === "win").length;
  const losses = outcomes.filter((o) => o === "loss").length;
  return (
    <span class="form">
      <span class="form-strip" aria-hidden="true">
        {[...outcomes].reverse().map((o) => <i class={o ?? "none"} />)}
      </span>
      <span>{wins} won, {losses} lost</span>
    </span>
  );
};

export const TrophyChart: FC<{ points: TrophyPoint[] }> = ({ points }) => {
  if (points.length < 3) return null;
  const first = points[0]!;
  const last = points.at(-1)!;
  const values = points.map((p) => p.trophies);
  const low = Math.min(...values);
  const span = Math.max(...values) - low || 1;
  const x = (day: number) => ((day - first.day) / (last.day - first.day)) * 600;
  const y = (value: number) => 92 - ((value - low) / span) * 84;
  const line = points.map((p) => `${x(p.day).toFixed(1)},${y(p.trophies).toFixed(1)}`).join(" ");
  const change = last.trophies - first.trophies;
  return (
    <figure class="chart">
      <svg viewBox="0 0 600 100" preserveAspectRatio="none" aria-hidden="true">
        <polygon points={`0,100 ${line} 600,100`} />
        <polyline points={line} vector-effect="non-scaling-stroke" />
      </svg>
      <figcaption>
        {num(first.trophies)} to {num(last.trophies)} trophies over {last.day - first.day} days ({signed(change)})
      </figcaption>
    </figure>
  );
};

export const CardImage: FC<{ card: Pick<Card, "name" | "art"> & { variant: Variant }; size?: number }> = ({ card, size = 72 }) => {
  const form = card.variant === "base" ? "" : ` (${card.variant})`;
  return (
    <img
      class="card" src={cardArt(card.art, card.variant)} data-fallback={form ? cardArt(card.art, "base") : undefined}
      alt={card.name + form} title={card.name + form} width={size} height={Math.round(size * 1.2)} loading="lazy"
    />
  );
};

export const Deck: FC<{ cards: (Pick<Card, "name" | "art"> & { variant: Variant })[]; size?: number; class?: string }> = (props) => (
  <span class={`deck ${props.class ?? ""}`}>{props.cards.map((card) => <CardImage card={card} size={props.size} />)}</span>
);

const BRAWL_CDN = "https://cdn.brawlify.com";
export const brawlImage = {
  brawler: (id: number) => `${BRAWL_CDN}/brawlers/borderless/${id}.png`,
  icon: (id: number | undefined) => `${BRAWL_CDN}/profile-icons/regular/${id ?? 28000000}.png`,
  club: (id: number | undefined) => `${BRAWL_CDN}/club-badges/regular/${id ?? 8000000}.png`,
  map: (id: number) => `${BRAWL_CDN}/maps/regular/${id}.png`,
  gadget: (id: number) => `${BRAWL_CDN}/gadgets/borderless/${id}.png`,
  starPower: (id: number) => `${BRAWL_CDN}/star-powers/borderless/${id}.png`,
};

export const BrawlerIcon: FC<{ id: number; name: string; size?: number }> = ({ id, name, size = 40 }) => (
  <img class="brawler" src={brawlImage.brawler(id)} alt={name} title={name || undefined} width={size} height={size} loading="lazy" />
);

/** One numbered place in a collection: the sticker when owned, its empty outline when not. */
export const Slot: FC<PropsWithChildren<{ number: number; name: string; note?: string; href?: string; max?: boolean; extra?: boolean }>> = ({
  number, name, note, href, max, extra, children,
}) => {
  const body = (
    <>
      <span class="place">{children ?? <span class="gap">{number}</span>}</span>
      <b>{name}</b>
      <small>{note ?? "Missing"}</small>
    </>
  );
  return (
    <li class={[children ? "" : "missing", max ? "max" : "", extra ? "extra" : ""].join(" ").trim() || undefined}>
      {href ? <a href={href}>{body}</a> : body}
    </li>
  );
};

export const Freshness: FC<{ at: number; stale: boolean }> = ({ at, stale }) => (
  <span class={stale ? "fresh stale" : "fresh"}>
    {stale ? `The game's API isn't responding. Showing data from ${ago(at)}.` : `Updated ${ago(at)}`}
  </span>
);
