import type { Card, CardLink, Claim, Side } from '../domain/types.ts';
import { brief } from './brief.ts';
import { externalLink, html, webUrl, type SafeHtml } from './html.ts';
import { CLAIM_GROUPS, KIND_NAMES, PLATFORM_NAMES, shortDate } from './labels.ts';

const SIDE_ARGUMENTS = 2;
const ARGUMENT_WORDS = 16;

export type BadgeTone = 'fact' | 'opinion' | 'bug' | 'author_says' | 'title-only' | 'unchecked' | 'sample';

export function badge(text: string, tone: BadgeTone): SafeHtml {
  return html`<span class="badge badge-${tone}">${text}</span>`;
}

export const syntheticLabel = (): SafeHtml => badge('условный пример', 'sample');

function host(url: string): string {
  const href = webUrl(url);
  return href ? new URL(href).hostname.replace(/^www\./, '') : 'источник';
}

/** Numbered references to the materials of the card; other URLs are studio posts. */
function refs(urls: string[], links: CardLink[]): SafeHtml {
  const chips = urls.map((url) => {
    const index = links.findIndex((link) => link.url === url);
    const link = links[index];
    if (!link) return externalLink(url, `студия: ${host(url)}`, 'ref', `Пост студии на ${host(url)}`);
    return externalLink(url, String(index + 1), 'ref', `Источник ${index + 1}: ${link.title}`);
  });
  return html`<span class="refs">${chips}</span>`;
}

function claimGroups(claims: Claim[], links: CardLink[]): SafeHtml[] {
  return CLAIM_GROUPS.flatMap(({ label, name, note }) => {
    const group = claims.filter((claim) => claim.label === label);
    if (!group.length) return [];
    return html`<section class="claims claims-${label}">
      <h3>${badge(name, label)} <span class="note">${note}</span></h3>
      <ul>
        ${group.map((claim) => html`<li>${claim.text} ${refs(claim.refs, links)}</li>`)}
      </ul>
    </section>`;
  });
}

function sides(list: Side[], links: CardLink[]): SafeHtml | null {
  if (!list.length) return null;
  return html`<section class="sides">
    <h3>О чём спорят</h3>
    ${list.map(
      (side) => html`<div class="side">
        <p class="position">${side.position}</p>
        <ul>
          ${side.arguments.slice(0, SIDE_ARGUMENTS).map((argument) => html`<li>${brief(argument, ARGUMENT_WORDS)}</li>`)}
        </ul>
        ${side.refs.length ? html`<p class="key-messages">Ключевые сообщения: ${refs(side.refs, links)}</p>` : null}
      </div>`,
    )}
  </section>`;
}

function originals(card: Card, date: string): SafeHtml {
  return html`<section class="originals">
    <h3>Источники</h3>
    <ol>
      ${card.links.map((link) => {
        const fresh = card.is_update && link.added_on === date;
        const meta = [PLATFORM_NAMES[link.platform], link.author, shortDate(link.published_at)].filter(Boolean);
        return html`<li>
          ${externalLink(
            link.url,
            html`<span class="link-title">${link.title || link.url}</span>
              <span class="note">${meta.join(' · ')}${fresh ? html` <mark>новое</mark>` : null}</span>`,
            'source',
          )}
        </li>`;
      })}
    </ol>
  </section>`;
}

/** Everything the closed card leaves out. */
function details(data: Card, date: string, gist: string): SafeHtml {
  return html`<details class="more">
    <summary>Подробнее</summary>
    ${gist !== data.summary_ru ? html`<p>${data.summary_ru}</p>` : null}
    ${data.what_is_new
      ? html`<p><mark><strong>Что нового:</strong> ${data.what_is_new}</mark></p>`
      : data.is_update
        ? html`<p class="note">Тема уже была в прошлых выпусках.</p>`
        : null}
    ${data.author_added ? html`<p><strong>Что автор добавил от себя:</strong> ${data.author_added}</p>` : null}
    ${sides(data.sides, data.links)} ${claimGroups(data.claims, data.links)} ${originals(data, date)}
  </details>`;
}

export function card(data: Card, date: string, lead = false): SafeHtml {
  const platforms = data.platforms.map((platform) => PLATFORM_NAMES[platform]).join(', ');
  const meta = [KIND_NAMES[data.kind], platforms, shortDate(data.published_at)].filter(Boolean);
  const kinds = CLAIM_GROUPS.filter(({ label }) => data.claims.some((claim) => claim.label === label));
  const gist = brief(data.summary_ru);
  const [original] = data.links;

  return html`<article class="card${lead ? ' lead' : ''}" id="card-${data.topic_id}">
    <h2 class="headline">${data.title_ru}</h2>
    <p class="gist">${gist}</p>
    <p class="meta">
      <span class="facts">${meta.join(' · ')}</span>
      ${kinds.map(({ label, name }) => badge(name, label))}
      ${data.title_only ? badge('только заголовок', 'title-only') : null}
      ${data.synthetic ? syntheticLabel() : null}
    </p>
    ${original
      ? externalLink(original.url, 'Оригинал ↗', 'original', `Оригинал: ${original.title || data.title_ru}`)
      : null}
    ${details(data, date, gist)}
  </article>`;
}
