import { createFileRoute } from "@tanstack/react-router";
import { useStatsConnectAuth, type ConnectedProfile } from "@statsconnect/auth";
import { gameById } from "@statsconnect/site-theme/games";
import { Button, Card, CardBody, CardHeader, HubHome, Notice, PlayerHeader, Skeleton, type HubGameTile } from "@statsconnect/site-ui";
import { gameIcons, seasonArt, seasonArtSources } from "virtual:statsconnect-season-art";
import { HubSearch } from "@/components/HubSearch";
import { games, type StatsConnectPlusOffer } from "@/lib/contracts";
import { gameHref, gameSectionHref } from "@/lib/hub-links";

export const Route = createFileRoute("/")({
  component: HomePage,
  head: () => ({
    meta: [
      { title: "StatsConnect — your games, one home" },
      {
        name: "description",
        content: "Connect your Clash Royale and Brawl Stars player profiles, then find the stats and tools made for each game.",
      },
    ],
  }),
});

const gameTiles: readonly HubGameTile[] = games.map((game) => ({
  game: game.id,
  label: game.name,
  href: gameHref(game.id),
  icon: gameIcons[game.id],
  sceneArt: seasonArt[game.id].scene,
  description: game.description,
  links: [
    { label: "Connect your player", href: `/connect/${game.id}` },
    ...game.sections.map((section) => ({ label: section.label, href: gameSectionHref(game.id, section.path) })),
  ],
}));

const steps = [
  { title: "Choose your game", detail: games.map((game) => game.name).join(" or ") + "." },
  { title: "Drop in your player tag", detail: "You’ll find it in your in-game profile." },
  { title: "Make yourself at home", detail: "Your player is here when you come back." },
] as const;

function HomePage() {
  const auth = useStatsConnectAuth();
  const connected = auth.profiles.length > 0;

  const title = auth.isLoading ? (
    <>
      <span className="sc-visually-hidden">Loading StatsConnect</span>
      <Skeleton shape="block" width="min(22rem, 80%)" height="3rem" />
    </>
  ) : connected ? "Your connected profiles" : "Know your game.";

  return (
    <HubHome
      title={title}
      tagline={connected
        ? "Open a saved player or connect another game below."
        : `${games.map((game) => game.name).join(". ")}. Your players, battles, and progress, together.`}
      search={<HubSearch />}
      heroArt={{
        wide: seasonArtSources.hub["hero-wide"]?.src ?? seasonArt.hub["hero-wide"],
        wideSrcSet: seasonArtSources.hub["hero-wide"]?.srcSet,
        wideAvifSrcSet: seasonArtSources.hub["hero-wide"]?.avifSrcSet,
        mobile: seasonArtSources.hub["hero-mobile"]?.src ?? seasonArt.hub["hero-mobile"],
        mobileSrcSet: seasonArtSources.hub["hero-mobile"]?.srcSet,
        mobileAvifSrcSet: seasonArtSources.hub["hero-mobile"]?.avifSrcSet,
      }}
      trackedLabel="Tracked"
      tracked={auth.profiles.map((profile) => ({
        label: profile.name,
        href: gameHref(profile.game, profile.tag),
        game: profile.game,
        icon: gameIcons[profile.game],
        gameLabel: gameById(profile.game).shortLabel,
      }))}
      connect={{ label: "Connect a profile", href: "/connect" }}
      games={gameTiles}
      placeholderTile={<span className="sc-caption">More games are on the way</span>}
      yourProfiles={
        <YourProfiles
          loading={auth.isLoading}
          profiles={auth.profiles}
          backendUnavailable={auth.profilesStatus === "error"}
        />
      }
      liveHeading={auth.plusOffer ? `${auth.plusOffer.name}, across the network.` : undefined}
      live={auth.plusOffer ? <PlusOffer offer={auth.plusOffer} /> : undefined}
    />
  );
}

function YourProfiles({
  loading,
  profiles,
  backendUnavailable,
}: {
  loading: boolean;
  profiles: readonly ConnectedProfile[];
  backendUnavailable: boolean;
}) {
  if (loading) {
    return [0, 1].map((index) => <Skeleton key={index} shape="block" height="4.5rem" />);
  }
  return (
    <>
      {backendUnavailable ? (
        <Notice tone="warning">Profile connections are temporarily unavailable. You can still open each game site.</Notice>
      ) : null}
      {profiles.length ? (
        <>
          {profiles.map((profile) => (
            <div key={`${profile.game}:${profile.tag}`} data-game={profile.game}>
              <PlayerHeader
                compact
                headingLevel={3}
                name={profile.name}
                tag={`#${profile.tag}`}
                avatar={gameIcons[profile.game]}
                game={profile.game}
                meta={[gameById(profile.game).label]}
                href={gameHref(profile.game, profile.tag)}
                trackAction={<Button size="sm" variant="secondary" href={gameHref(profile.game, profile.tag)}>View player stats</Button>}
              />
            </div>
          ))}
          <div className="hub-actions">
            <span className="sc-caption">
              {profiles.length} connected {profiles.length === 1 ? "profile" : "profiles"}
            </span>
            <Button size="sm" variant="ghost" href="/settings/connections">Manage profiles</Button>
          </div>
        </>
      ) : (
        <Card>
          <CardHeader level={3} title="Bring your player along." eyebrow="Connect a profile" />
          <CardBody className="hub-stack">
            <p className="sc-muted">Your tag connects the dots. Save a player profile for each game and pick up where you left off.</p>
            <ol className="hub-steps hub-steps--row">
              {steps.map((step, index) => (
                <li key={step.title}>
                  <span className="sc-num">{String(index + 1).padStart(2, "0")}</span>
                  <div>
                    <strong>{step.title}</strong>
                    <p className="sc-muted">{step.detail}</p>
                  </div>
                </li>
              ))}
            </ol>
            <div>
              <Button variant="primary" href="/connect">Connect a profile</Button>
            </div>
          </CardBody>
        </Card>
      )}
    </>
  );
}

function PlusOffer({ offer }: { offer: StatsConnectPlusOffer }) {
  return (
    <Card>
      <CardHeader level={3} title={offer.name} eyebrow="Membership is not available yet" />
      <CardBody className="hub-stack">
        <p className="sc-muted">{offer.scope}.</p>
        <ul className="hub-list">{offer.features.map((feature) => <li key={feature}>{feature}</li>)}</ul>
        <Notice tone="info">{offer.notice}</Notice>
      </CardBody>
    </Card>
  );
}
