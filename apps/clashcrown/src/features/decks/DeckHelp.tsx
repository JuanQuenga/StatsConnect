import { Card as Panel, CardBody, CardHeader, SiteUiLink } from "@statsconnect/site-ui";
import { clashDeckContent } from "../../../../../shared/clash-deck-content";

/** The static "How to choose a Clash Royale deck" guide under the deck tools (English only, as in the pre-rendered page). */
export function DeckHelp() {
  const content = clashDeckContent;
  return (
    <Panel aria-labelledby="deck-help-title" lang="en" className="cr-deck-help">
      <CardHeader title={<span id="deck-help-title">{content.workflowTitle}</span>} />
      <CardBody className="cr-prose cr-deck-help__body">
        <p>{content.intro}</p>
        <ol className="cr-deck-help__steps">
          {content.steps.map((step, index) => (
            <li key={step.title}>
              <h3>{index + 1}. {step.title}</h3>
              <p>{step.copy}</p>
            </li>
          ))}
        </ol>
        {content.questions.map((item) => (
          <div key={item.question} className="cr-deck-help__question">
            <h3>{item.question}</h3>
            <p>{item.answer}</p>
          </div>
        ))}
        <nav aria-label="Continue comparing decks" className="cr-deck-help__links">
          {content.links.map((link) => <SiteUiLink key={link.path} href={link.path} className="sc-link">{link.label}</SiteUiLink>)}
          <a href="https://statsconnect.app/data-methodology" className="sc-link">Data sources and methodology</a>
        </nav>
      </CardBody>
    </Panel>
  );
}
