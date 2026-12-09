import type { Card, CardLink, Claim, Side } from '../domain/types.ts';
import { externalLink, html, webUrl, type SafeHtml } from './html.ts';
import { CLAIM_GROUPS, KIND_NAMES, PLATFORM_NAMES, shortDate } from './labels.ts';

export function stamp(text: string, variant = ''): SafeHtml {
  return html`<span class="stamp ${variant}">${text}</span>`;
}

export const syntheticLabel = (): SafeHtml => html`<span class="sample">УСЛОВНЫЙ ПРИМЕР</span>`;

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
  return CLAIM_GROUPS.flatMap(({ label, stamp: name, note }) => {
    const group = claims.filter((claim) => claim.label === label);
    if (!group.length) return [];
    return html`<section class="claims claims-${label}">
      <h4>${stamp(name)} <span class="note">${note}</span></h4>
      <ul>
        ${group.map((claim) => html`<li>${claim.text} ${refs(claim.refs, links)}</li>`)}
      </ul>
    </section>`;
  });
}

function sides(list: Side[], links: CardLink[]): SafeHtml | null {
  if (!list.length) return null;
  return html`<section class="sides">
    <h4>О чём спорят</h4>
    ${list.map(
      (side) => html`<div class="side">
        <p class="position">${side.position}</p>
        <ul>
          ${side.arguments.map((argument) => html`<li>${argument}</li>`)}
        </ul>
        ${side.refs.length ? html`<p class="key-messages">Ключевые сообщения: ${refs(side.refs, links)}</p>` : null}
      </div>`,
    )}
  </section>`;
}

function originals(card: Card, date: string): SafeHtml {
  return html`<section class="originals">
    <h4>Оригиналы</h4>
    <ol>
      ${card.links.map((link) => {
        const fresh = card.is_update && link.added_on === date;
        const meta = [PLATFORM_NAMES[link.platform], link.author, shortDate(link.published_at)].filter(Boolean);
        return html`<li>
          ${externalLink(
            link.url,
            html`<span class="link-title">${link.title || link.url}</span>
              <span class="note">${meta.join(' · ')}${fresh ? html` <mark>новое</mark>` : null}</span>`,
            'original',
          )}
        </li>`;
      })}
    </ol>
  </section>`;
}

export function card(data: Card, date: string, lead = false): SafeHtml {
  const platforms = data.platforms.map((platform) => PLATFORM_NAMES[platform]).join(', ');
  const heading = lead
    ? html`<h2 class="headline">${data.title_ru}</h2>`
    : html`<h3 class="headline">${data.title_ru}</h3>`;
  const marks = [data.title_only ? stamp('ТОЛЬКО ЗАГОЛОВОК') : null, data.synthetic ? syntheticLabel() : null];

  return html`<article class="card${lead ? ' lead' : ''}">
    <p class="kicker">${KIND_NAMES[data.kind]} · ${platforms} · ${shortDate(data.published_at)}</p>
    ${heading}
    ${data.authors.length ? html`<p class="byline">${data.authors.join(', ')}</p>` : null}
    ${data.title_only || data.synthetic ? html`<p class="marks">${marks}</p>` : null}
    <p class="summary">${data.summary_ru}</p>
    ${data.what_is_new
      ? html`<p class="what-new"><mark><strong>Что нового:</strong> ${data.what_is_new}</mark></p>`
      : data.is_update
        ? html`<p class="note">Тема уже была в прошлых выпусках.</p>`
        : null}
    ${data.author_added
      ? html`<p class="added"><strong>Что автор добавил от себя:</strong> ${data.author_added}</p>`
      : null}
    ${sides(data.sides, data.links)} ${claimGroups(data.claims, data.links)} ${originals(data, date)}
  </article>`;
}
