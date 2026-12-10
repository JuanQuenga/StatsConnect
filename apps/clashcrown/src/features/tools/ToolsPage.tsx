import { useState, type FormEvent } from "react";
import { ArrowLeftRight, Check, Clipboard, ExternalLink, Layers, Link2, Search, Tag, TrendingUp } from "lucide-react";
import { Button, Card as Panel, CardBody, CardHeader, Input, LinkCard, Notice, Page, PageHeader } from "@statsconnect/site-ui";
import { normalizeTag } from "@/lib/clash/tag";
import { useDocumentHead } from "@/lib/documentHead";
import { useI18n } from "@/lib/i18n";

type ParsedDeckLink = { url: string; cardIds: number[] };

function parseDeckLink(input: string): ParsedDeckLink | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.hostname !== "link.clashroyale.com") return null;

  const match = trimmed.match(/[?&]deck=([0-9;]+)/i);
  if (!match?.[1]) return null;
  const cardIds = match[1].split(";").map(Number);
  if (cardIds.length !== 8 || cardIds.some((id) => !Number.isSafeInteger(id) || id <= 0)) return null;
  return { url: trimmed, cardIds };
}

/** Player Tools: tag cleaner, deck-link parser, the chest-cycle explainer and links to the other utilities. */
export default function ToolsPage() {
  const { locale, t } = useI18n();
  useDocumentHead({
    title: `${t("tools.title")} | StatsConnect · Clash Royale statistics`,
    description: t("tools.description"),
    meta: [
      { attribute: "property", key: "og:title", content: `${t("tools.title")} | StatsConnect · Clash Royale statistics` },
      { attribute: "property", key: "og:description", content: t("tools.description") },
    ],
    canonical: "/tools",
  });

  return (
    <Page className="cr-tools-page">
      <PageHeader title={t("tools.title")} description={t("tools.description")} />

      <div className="cr-two-up">
        <TagCleaner />
        <DeckLinkParser />
      </div>

      <Panel aria-labelledby="tools-chests-heading">
        <CardHeader
          title={<span id="tools-chests-heading" className="cr-inline-icon"><Clipboard aria-hidden="true" />{t("tools.chests")}</span>}
          action={<Button size="sm" href="/players" icon={<Search />}>{t("tools.openPlayer")}</Button>}
        />
        <CardBody className="sc-stack">
          <p className="sc-muted">{t("tools.chestCopy")}</p>
          <ol className="cr-steps">
            <li><span className="cr-steps__n sc-num">1</span><span>{locale === "es" ? "Busca un jugador por etiqueta; los nombres por sí solos no identifican un perfil oficial." : "Look up a player by tag; names alone do not identify an official profile."}</span></li>
            <li><span className="cr-steps__n sc-num">2</span><span>{locale === "es" ? "La posición +0 es el próximo cofre. +N cuenta cuántos cofres se abren antes." : "Position +0 is the next chest. +N counts how many chests are opened before it."}</span></li>
            <li><span className="cr-steps__n sc-num">3</span><span>{locale === "es" ? "La lista es una instantánea de la API. Actualiza el perfil después de abrir cofres para mover la cola." : "The list is an API snapshot. Refresh the profile after opening chests to move the queue."}</span></li>
          </ol>
        </CardBody>
      </Panel>

      <nav className="cr-link-grid" aria-label={t("tools.title")}>
        <LinkCard href="/decks" icon={<Layers />} title={t("nav.decks")} description={locale === "es" ? "Coste medio, ciclo de cuatro cartas y enlace oficial." : "Average cost, four-card cycle, and official deck link."} />
        <LinkCard href="/players/compare" icon={<ArrowLeftRight />} title={locale === "es" ? "Comparar jugadores" : "Compare players"} description={locale === "es" ? "Compara dos perfiles oficiales lado a lado." : "Compare two official profiles side by side."} />
        <LinkCard href="/players" icon={<TrendingUp />} title={t("player.upgradePlanner")} description={locale === "es" ? "Abre un jugador y planifica mejoras con su colección real." : "Open a player and plan upgrades from the real collection."} />
      </nav>
    </Page>
  );
}

function TagCleaner() {
  const { locale, t } = useI18n();
  const [input, setInput] = useState("");
  const [result, setResult] = useState("");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      const cleaned = normalizeTag(input.toUpperCase().replaceAll("O", "0"));
      setResult(cleaned);
      setError("");
      setCopied(false);
    } catch (caught) {
      setResult("");
      setError(caught instanceof Error ? caught.message : "Invalid tag");
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(`#${result}`);
      setCopied(true);
    } catch {
      setCopied(false);
      setError(locale === "es" ? "El navegador bloqueó el portapapeles." : "The browser blocked clipboard access.");
    }
  }

  return (
    <Panel aria-labelledby="tools-tag-heading">
      <CardHeader title={<span id="tools-tag-heading" className="cr-inline-icon"><Tag aria-hidden="true" />{t("tools.tagCleaner")}</span>}>
        <p className="sc-caption">{t("tools.tagCopy")}</p>
      </CardHeader>
      <CardBody className="sc-stack">
        <form onSubmit={submit} className="sc-stack">
          <label htmlFor="tag-cleaner" className="cr-label">{locale === "es" ? "Etiqueta de Clash Royale" : "Clash Royale tag"}</label>
          <div className="cr-inline-form">
            <Input id="tag-cleaner" value={input} onChange={(event) => setInput(event.target.value)} placeholder="#P0LYQ" autoComplete="off" />
            <Button type="submit" variant="primary">{t("tools.clean")}</Button>
          </div>
        </form>
        {error ? <Notice tone="negative">{error}</Notice> : null}
        {result ? (
          <div className="cr-tool-result" role="status">
            <code className="cr-code sc-num">#{result}</code>
            <Button size="icon-sm" variant="ghost" onClick={() => void copy()} aria-label={t("tools.copy")}>
              {copied ? <Check aria-hidden="true" /> : <Clipboard aria-hidden="true" />}
            </Button>
            <span className="cr-push-end cr-row-actions">
              <Button size="sm" href={`/players/${result}`}>{t("tools.openPlayer")}</Button>
              <Button size="sm" href={`/clans/${result}`}>{t("tools.openClan")}</Button>
            </span>
          </div>
        ) : null}
      </CardBody>
    </Panel>
  );
}

function DeckLinkParser() {
  const { locale, t } = useI18n();
  const [input, setInput] = useState("");
  const [result, setResult] = useState<ParsedDeckLink | null>(null);
  const [error, setError] = useState("");

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = parseDeckLink(input);
    setResult(parsed);
    setError(parsed ? "" : t("tools.invalidLink"));
  }

  return (
    <Panel aria-labelledby="tools-link-heading">
      <CardHeader title={<span id="tools-link-heading" className="cr-inline-icon"><Link2 aria-hidden="true" />{t("tools.linkParser")}</span>}>
        <p className="sc-caption">{t("tools.linkCopy")}</p>
      </CardHeader>
      <CardBody className="sc-stack">
        <form onSubmit={submit} className="sc-stack">
          <label htmlFor="deck-link" className="cr-label">{locale === "es" ? "Enlace oficial del mazo" : "Official deck link"}</label>
          <div className="cr-inline-form">
            <Input id="deck-link" type="url" value={input} onChange={(event) => setInput(event.target.value)} placeholder="https://link.clashroyale.com/…" />
            <Button type="submit" variant="primary">{t("tools.parse")}</Button>
          </div>
        </form>
        {error ? <Notice tone="negative">{error}</Notice> : null}
        {result ? (
          <div className="sc-stack" role="status">
            <Notice tone="positive" icon={<Check />}>{locale === "es" ? "Dominio oficial y ocho identificadores de carta válidos." : "Official domain and eight valid card identifiers."}</Notice>
            <ol className="cr-id-grid">
              {result.cardIds.map((id, index) => <li key={`${id}-${index}`}><span className="sc-caption sc-num">{index + 1}</span><code className="cr-code sc-num">{id}</code></li>)}
            </ol>
            <Button variant="primary" href={result.url} target="_blank" rel="noopener noreferrer" iconEnd={<ExternalLink />} className="cr-start">{t("common.open")}</Button>
          </div>
        ) : null}
      </CardBody>
    </Panel>
  );
}
