import { useMutation } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { CommunityPanel } from "@statsconnect/monetization";
import { useStatsConnectAuth, type ConnectedProfile } from "@statsconnect/auth";
import { Button, Card, CardBody, CardHeader, Dialog, DialogContent, Page, PageHeader } from "@statsconnect/site-ui";
import { ArrowRight, Link2, Trash2 } from "lucide-react";
import { useState } from "react";
import { gameIcons } from "virtual:statsconnect-season-art";
import { PageStatus } from "@/components/ui-helpers";
import { gameName, games } from "@/lib/contracts";
import { gameHref } from "@/lib/hub-links";

export const Route = createFileRoute("/settings/connections")({
  component: ConnectionsPage,
  head: () => ({ meta: [{ title: "Connections · StatsConnect" }] }),
});

function ConnectionsPage() {
  const auth = useStatsConnectAuth();
  const [pendingDisconnect, setPendingDisconnect] = useState<ConnectedProfile | null>(null);
  const disconnect = useMutation({
    mutationFn: (profile: ConnectedProfile) => auth.removeProfile(profile.game, profile.tag),
    onSuccess: () => setPendingDisconnect(null),
  });

  return (
    <Page className="hub-stack hub-stack--loose">
      <PageHeader
        eyebrow="Settings"
        title="Connections"
        description="Open, replace, or remove profiles saved in this browser and your signed-in account."
      />

      <div className="hub-stack">
        {games.map((game) => {
          const profiles = auth.profiles.filter((profile) => profile.game === game.id);
          return (
            <Card key={game.id} data-game={game.id} className="hub-connection">
              <CardHeader
                title={<span className="hub-connection__title"><img src={gameIcons[game.id]} alt="" width={24} height={24} />{game.name}</span>}
                action={
                  <Button size="sm" variant={profiles.length ? "secondary" : "primary"} href={`/connect/${game.id}`} icon={<Link2 />}>
                    {profiles.length ? "Connect another" : "Connect"}
                  </Button>
                }
              />
              <CardBody>
                {profiles.length ? (
                  <ul className="hub-rows">
                    {profiles.map((profile) => (
                      <li key={profile.tag}>
                        <div className="hub-rows__name">
                          <p>{profile.name}</p>
                          <p className="sc-caption">#{profile.tag}</p>
                        </div>
                        <div className="hub-actions">
                          <Button size="sm" href={gameHref(game.id, profile.tag)} icon={<ArrowRight />}>Open</Button>
                          <Button size="sm" variant="danger" icon={<Trash2 />} onClick={() => setPendingDisconnect(profile)}>Disconnect</Button>
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="sc-eyebrow sc-muted">No connected profiles</p>
                )}
              </CardBody>
            </Card>
          );
        })}
      </div>

      {auth.profilesStatus === "error" ? (
        <PageStatus tone="error">{auth.profilesError ?? "Connected profiles could not be synchronized."}</PageStatus>
      ) : null}
      {disconnect.isError ? <PageStatus tone="error">{disconnect.error.message}</PageStatus> : null}

      <CommunityPanel
        supportUrl={import.meta.env.VITE_STATSCONNECT_SUPPORT_URL}
        monthlySupportUrl={import.meta.env.VITE_STATSCONNECT_MONTHLY_SUPPORT_URL}
        supportPortalUrl={import.meta.env.VITE_STATSCONNECT_SUPPORT_PORTAL_URL}
      />

      <Dialog
        open={pendingDisconnect !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDisconnect(null);
        }}
      >
        <DialogContent
          title={`Disconnect ${pendingDisconnect ? gameName(pendingDisconnect.game) : "game"}?`}
          description="This profile will be removed from this browser and your signed-in account."
          footer={
            <>
              <Button onClick={() => setPendingDisconnect(null)}>Cancel</Button>
              <Button
                variant="danger"
                disabled={!pendingDisconnect || disconnect.isPending}
                onClick={() => {
                  if (pendingDisconnect) disconnect.mutate(pendingDisconnect);
                }}
              >
                {disconnect.isPending ? "Disconnecting…" : "Disconnect"}
              </Button>
            </>
          }
        />
      </Dialog>
    </Page>
  );
}
