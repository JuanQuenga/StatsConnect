import type { FC } from "hono/jsx";

const EMAIL = "harmiox@gmail.com";
const PORTAL = "https://billing.stripe.com/p/login/bJedRaffk3lr7igdOG4AU00";

export const About: FC = () => (
  <article class="prose sheet">
    <h1>About StatsConnect</h1>
    <p>
      StatsConnect looks up Clash Royale and Brawl Stars players, clans and clubs, and shows what's winning at the top of
      each leaderboard. It's a small demo built by Juan Quenga, an independent developer. There are no accounts, ads or payments.
    </p>
    <h2>Finding your tag</h2>
    <p>Open your profile in the game. The tag is the code starting with # under your name. Name search only knows players this site has already seen, so a tag is the sure way in.</p>
    <h2>Where the numbers come from</h2>
    <ul>
      <li>Profiles, battle logs and leaderboards come from Supercell's official APIs. Profiles refresh after 5 minutes, clans and clubs after 15, and leaderboards after 30.</li>
      <li>Win rates come from a sample. Every half hour the site reads the battle logs of 10 leaderboard players per game, counts both sides of each new battle once, and adds up the last 7 days.</li>
      <li>The sample is top-level play, so expect different results at lower trophies. Sampled players also win more than most, which flatters their favourite picks. Small samples swing a lot, which is why the number of battles is always shown.</li>
      <li>Ranked lists treat every entry as if it had played 20 extra even battles. That keeps a lucky 3–0 off the top.</li>
      <li>Trophy charts start the day a player is first looked up, or first reaches the Brawl Stars top 200.</li>
      <li>Brawler descriptions and artwork come from <a href="https://brawlify.com" rel="noopener">Brawlify</a>.</li>
    </ul>
    <h2>Contact</h2>
    <p>
      Found something wrong? Email <a href={`mailto:${EMAIL}`}>{EMAIL}</a> with the page address. If you made a
      support contribution in the past, manage it in the <a href={PORTAL} rel="noopener">Stripe billing portal</a>.
    </p>
  </article>
);

export const Privacy: FC = () => (
  <article class="prose sheet">
    <h1>Privacy</h1>
    <p class="dim">Last updated December 22, 2026</p>
    <h2>What this site stores</h2>
    <p>
      Public game data: player, clan and club details, rankings and battle results from the game APIs. A searched player's
      name, tag and trophies may stay in the database for up to 120 days so they can be found by name and charted.
    </p>
    <p>There are no accounts, cookies, ads or analytics scripts. Your recently viewed players are saved only in your browser, and you can clear them on the home page.</p>
    <h2>Other services</h2>
    <p>
      The site runs on Cloudflare, which processes your IP address and browser details to deliver pages, limit abuse and keep
      short-lived logs. Game artwork loads from Supercell and Brawlify, so those services receive your IP address too.
    </p>
    <h2>Removing data</h2>
    <p>
      To have a player removed from name search and trophy history, or to ask about an account on the earlier version of this
      site, email <a href={`mailto:${EMAIL}`}>{EMAIL}</a>. This doesn't change anything in the game itself.
    </p>
  </article>
);

export const Terms: FC = () => (
  <article class="prose sheet">
    <h1>Terms</h1>
    <p class="dim">Last updated December 22, 2026</p>
    <p>StatsConnect is a free fan project. By using it you agree to these terms.</p>
    <h2>Fair use</h2>
    <p>Don't flood the site with automated requests or resell its data. For data at scale, use Supercell's official APIs.</p>
    <h2>Game content</h2>
    <p>
      Clash Royale, Brawl Stars and their names and artwork belong to Supercell. This site follows
      Supercell's <a href="https://supercell.com/en/fan-content-policy/" rel="noopener">Fan Content Policy</a> and isn't affiliated with or endorsed by Supercell.
    </p>
    <h2>No guarantees</h2>
    <p>
      The site is provided as is. Numbers can be late or wrong, the game is always right, and the site may change or shut
      down at any time. To the extent the law allows, StatsConnect and its operator aren't liable for losses from using it.
    </p>
    <h2>Contact</h2>
    <p>Questions go to <a href={`mailto:${EMAIL}`}>{EMAIL}</a>.</p>
  </article>
);
