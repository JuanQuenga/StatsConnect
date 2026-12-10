import { useState, type FormEvent } from "react";
import { Check, Copy, Download, Star, Trash2 } from "lucide-react";
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, Entity, Input, Notice } from "@statsconnect/site-ui";
import { usePersonalization } from "@/components/personalization/PersonalizationProvider";

type Profiles = ReturnType<typeof usePersonalization>["profiles"];

/**
 * Saved profiles from the Personalization Store (browser-local, optionally
 * synced between paired browsers), with alert preferences, pairing and the
 * privacy controls. Distinct from account-backed Profile Tracking.
 */
export function SavedProfiles() {
  const personalization = usePersonalization();
  const [pairCode, setPairCode] = useState("");
  const [pairExpiresAt, setPairExpiresAt] = useState<number | null>(null);
  const [pairInput, setPairInput] = useState("");
  const [pairMessage, setPairMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const defaultProfile = personalization.profiles.find((profile) => profile.kind === "players" && profile.isDefault);
  const players = personalization.profiles.filter((profile) => profile.kind === "players");
  const clans = personalization.profiles.filter((profile) => profile.kind === "clans");
  const alertsEnabled = Object.values(personalization.preferences).some(Boolean);
  const syncLabels = { local: "Local fallback", connecting: "Connecting sync…", synced: "Synced", error: "Local changes saved" } as const;

  async function createPairCode() {
    setBusy(true);
    setPairMessage("");
    try {
      const result = await personalization.createPairCode();
      setPairCode(result.code);
      setPairExpiresAt(result.expiresAt);
    } catch (error) {
      setPairMessage(error instanceof Error ? error.message : "Could not create a pairing code.");
    } finally {
      setBusy(false);
    }
  }

  async function submitPair(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setPairMessage("");
    try {
      await personalization.pairWithCode(pairInput);
      setPairInput("");
      setPairMessage("Paired. Dashboard profiles from both browsers are being merged.");
    } catch (error) {
      setPairMessage(error instanceof Error ? error.message : "Could not pair this browser.");
    } finally {
      setBusy(false);
    }
  }

  async function setPreference(key: keyof typeof personalization.preferences, checked: boolean) {
    await personalization.updatePreferences({ ...personalization.preferences, [key]: checked }).catch(() => undefined);
  }

  async function clearEverything() {
    if (!window.confirm("Delete all dashboard profiles, recents, preferences, observations, and paired browser access? This cannot be undone.")) return;
    setBusy(true);
    await personalization.clearAll().catch(() => undefined);
    setBusy(false);
  }

  return (
    <Card aria-labelledby="personal-dashboard-title">
      <CardHeader
        title={<span id="personal-dashboard-title">Saved profiles</span>}
        action={<Badge tone={personalization.status === "synced" ? "positive" : "neutral"}>{syncLabels[personalization.status]}</Badge>}
      />
      <CardBody className="sc-stack">
        {personalization.error ? <Notice tone="warning">{personalization.error}</Notice> : null}
        {defaultProfile ? (
          <div className="cr-default-profile">
            <Entity
              name={defaultProfile.name}
              href={`/players/${defaultProfile.tag}`}
              icon={<Star aria-hidden="true" />}
              sub={`Default player · #${defaultProfile.tag}${defaultProfile.clan ? ` · ${defaultProfile.clan}` : ""}`}
            />
            <Button size="sm" variant="primary" href={`/players/${defaultProfile.tag}`}>Open profile</Button>
          </div>
        ) : null}
        {!personalization.profiles.length ? (
          <EmptyState compact title="Save a player or clan to see it here." action={<Button size="sm" href="/players">Find a player</Button>} />
        ) : (
          <div className="cr-two-up">
            <SavedList title="Players" profiles={players} />
            <SavedList title="Clans" profiles={clans} />
          </div>
        )}

        <details className="cr-note cr-settings">
          <summary>Personalization, alerts &amp; privacy</summary>
          <div className="cr-settings__grid">
            <section className="sc-stack" aria-labelledby="cr-alerts-title">
              <h3 id="cr-alerts-title" className="cr-label">Browser alerts</h3>
              <p>Opt in by signal. Alerts are checked only when a dashboard profile is opened or refreshed while StatsConnect Clash Royale is running; there is no background observation.</p>
              <Preference checked={personalization.preferences.chestAlerts} label="Next chest changes" onChange={(checked) => setPreference("chestAlerts", checked)} />
              <Preference checked={personalization.preferences.progressionAlerts} label="Player trophy gains" onChange={(checked) => setPreference("progressionAlerts", checked)} />
              <Preference checked={personalization.preferences.warAlerts} label="Clan war trophy gains" onChange={(checked) => setPreference("warAlerts", checked)} />
              {alertsEnabled && personalization.notificationPermission !== "granted" ? (
                <Button size="sm" onClick={() => void personalization.requestNotifications()}>Enable browser delivery</Button>
              ) : null}
              <small>Browser permission: {personalization.notificationPermission}. If delivery is blocked or unsupported, preferences still sync but no system notification is shown.</small>
            </section>

            <section className="sc-stack" aria-labelledby="cr-pair-title">
              <h3 id="cr-pair-title" className="cr-label">Pair another browser</h3>
              {personalization.status === "local" ? (
                <p>Local fallback is active because Convex is not configured. Dashboard saves and privacy controls still work on this browser, but pairing is unavailable.</p>
              ) : (
                <>
                  <p>Create a one-time code here, then enter it on the other browser. Codes expire after 10 minutes and are consumed once.</p>
                  <Button size="sm" disabled={busy} onClick={() => void createPairCode()}>Create pairing code</Button>
                  {pairCode ? (
                    <p className="cr-pair-code">
                      <code>{pairCode}</code>
                      <Button size="icon-sm" variant="ghost" aria-label="Copy pairing code" onClick={() => void navigator.clipboard.writeText(pairCode)}><Copy aria-hidden="true" /></Button>
                      <small>Expires {pairExpiresAt ? new Date(pairExpiresAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "soon"}</small>
                    </p>
                  ) : null}
                  <form className="cr-pair-form" onSubmit={submitPair}>
                    <Input size="sm" aria-label="Code from another browser" value={pairInput} onChange={(event) => setPairInput(event.target.value)} autoComplete="off" spellCheck={false} placeholder="XXXXXX-XXXXXX-…" />
                    <Button size="sm" type="submit" disabled={busy || !pairInput.trim()}>Pair</Button>
                  </form>
                  {pairMessage ? <p role="status">{pairMessage}</p> : null}
                  {personalization.devices.length ? <small>{personalization.devices.length} paired browser{personalization.devices.length === 1 ? "" : "s"} currently have access.</small> : null}
                </>
              )}
            </section>

            <section className="sc-stack" aria-labelledby="cr-data-title">
              <h3 id="cr-data-title" className="cr-label">Your data</h3>
              <p>Export the readable personalization record or permanently clear the synced account and revoke every paired browser.</p>
              <span className="cr-row-actions cr-row-actions--start">
                <Button size="sm" onClick={personalization.exportData} icon={<Download />}>Export JSON</Button>
                <Button size="sm" variant="danger" disabled={busy} onClick={() => void clearEverything()} icon={<Trash2 />}>Clear all data</Button>
              </span>
              <small>Export excludes private device capabilities and pairing codes.</small>
            </section>
          </div>
        </details>
      </CardBody>
    </Card>
  );
}

function SavedList({ title, profiles }: { title: string; profiles: Profiles }) {
  const personalization = usePersonalization();
  return (
    <section className="sc-stack" aria-label={title}>
      <h3 className="cr-label">{title} <span className="sc-num sc-muted">{profiles.length}</span></h3>
      {profiles.length ? (
        <ul className="cr-list">
          {profiles.map((profile) => (
            <li key={`${profile.kind}:${profile.tag}`}>
              <Entity name={profile.name} href={`/${profile.kind}/${profile.tag}`} sub={`#${profile.tag}${profile.clan ? ` · ${profile.clan}` : ""}`} />
              <span className="cr-row-actions">
                {profile.kind === "players" ? (
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label={`${profile.isDefault ? "Remove" : "Make"} ${profile.name} ${profile.isDefault ? "as" : "the"} default player`}
                    aria-pressed={profile.isDefault}
                    onClick={() => void personalization.setDefault(profile.isDefault ? null : profile.tag)}
                  >
                    {profile.isDefault ? <Check aria-hidden="true" /> : <Star aria-hidden="true" />}
                  </Button>
                ) : null}
                <Button size="icon-sm" variant="ghost" aria-label={`Remove ${profile.name} from dashboard`} onClick={() => void personalization.untrack(profile.kind, profile.tag)}>
                  <Trash2 aria-hidden="true" />
                </Button>
              </span>
            </li>
          ))}
        </ul>
      ) : <p className="sc-muted">No dashboard {title.toLowerCase()} yet.</p>}
    </section>
  );
}

function Preference({ checked, label, onChange }: { checked: boolean; label: string; onChange: (checked: boolean) => Promise<void> }) {
  return (
    <label className="cr-check">
      <input type="checkbox" checked={checked} onChange={(event) => void onChange(event.target.checked)} />
      <span>{label}</span>
    </label>
  );
}
