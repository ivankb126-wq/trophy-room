import type { ChainStep, ChoiceFlag, Certainty, Guide } from '../shared/guide-types.ts';
import { findItem, sectionName } from '../lib/guide-progress.ts';

// Same words in every guide, so a label always means the same thing.
export const FLAG_LABELS: Record<ChoiceFlag, string> = {
  'critical-dialogue': 'Key dialogue',
  ending: 'Ending requirement',
  missable: 'Missable trophy',
  irreversible: 'No going back',
  'run-only': 'This run only',
};

export const CERTAINTY_TEXT: Record<Certainty, string> = {
  confirmed: 'Confirmed: two or more guides agree.',
  'one-source': 'Only one guide says this.',
  unverified: 'Not confirmed: the guides disagree or only hint at it.',
};

const ROLE_LABELS: Record<ChainStep['role'], string> = {
  must: 'must',
  helps: 'helps',
  optional: 'optional',
  unverified: 'not confirmed',
};

export function FlagChips({ flags }: { flags?: ChoiceFlag[] }) {
  if (!flags?.length) return null;
  return (
    <span class="flag-chips">
      {flags.map((f) => (
        <span key={f} class={`flag-chip flag-${f}`}>
          {FLAG_LABELS[f]}
        </span>
      ))}
    </span>
  );
}

/** Trophy conflicts and choice chains, shown on the Roadmap before the walkthrough. */
export function ChoiceMapView({ guide, slug }: { guide: Guide; slug: string }) {
  const map = guide.choiceMap;
  if (!map) return null;
  const runTitle = (id?: string) => guide.runs?.find((r) => r.id === id)?.short;
  const stepLink = (step: ChainStep) => {
    const found = step.itemId ? findItem(guide, step.itemId) : undefined;
    return found ? { href: `#/game/${slug}/chapters/${found.section.id}/${found.item.id}`, where: sectionName(guide, found.section) } : null;
  };

  return (
    <div class="choice-map">
      <h2 class="stage-title">Choices that decide trophies</h2>
      {map.intro ? <p class="block-note">{map.intro}</p> : null}

      {map.conflicts?.length ? (
        <div class="conflicts">
          <h3 class="block-title">Trophies that need different runs</h3>
          <ul class="conflict-list">
            {map.conflicts.map((c) => (
              <li key={c.title}>
                <b>{c.title}</b> {c.text}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <h3 class="block-title chains-title">How early choices lead to trophies</h3>
      <p class="small chains-help">Tap a chain to see each step. Tap a step to jump to it in the walkthrough.</p>
      {map.chains.map((chain) => (
        <details key={chain.id} class="chain">
          <summary>
            <span class="chain-title">{chain.title}</span>
            <span class="chain-meta">
              {runTitle(chain.run) ? <span class="chain-run">{runTitle(chain.run)}</span> : null}
              <span class="chain-result">{chain.result}</span>
            </span>
          </summary>
          <ol class="chain-steps">
            {chain.steps.map((step, i) => {
              const link = stepLink(step);
              const body = (
                <>
                  <span class="chain-when">
                    {step.when}
                    <span class={`role role-${step.role}`}>{ROLE_LABELS[step.role]}</span>
                  </span>
                  <span class="chain-text">{step.text}</span>
                </>
              );
              return (
                <li key={i} class="chain-step">
                  {link ? (
                    <a href={link.href} class="chain-box" aria-label={`${step.when}: ${step.text}. Open in ${link.where}`}>
                      {body}
                    </a>
                  ) : (
                    <div class="chain-box">{body}</div>
                  )}
                </li>
              );
            })}
          </ol>
          <div class="chain-ends">
            <div class="chain-end right">
              <span class="end-label">Right path</span>
              <span>{chain.result}</span>
            </div>
            <div class="chain-end wrong">
              <span class="end-label">Wrong path</span>
              <span>{chain.wrong}</span>
            </div>
          </div>
        </details>
      ))}
    </div>
  );
}
