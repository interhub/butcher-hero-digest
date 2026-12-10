import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Card, Issue } from '../domain/types.ts';
import { HIGHLIGHTS, MAIN_CARDS, rankCards } from './brief.ts';
import { card } from './card.ts';
import { html, trusted, type SafeHtml } from './html.ts';
import { dateTime, issueDateName } from './labels.ts';
import { excluded, highlights, picture, queue, sources, trouble, verdict } from './sections.ts';

export const PUBLIC_DIR = join(import.meta.dirname, '..', '..', 'public');

const STYLE = readFileSync(join(PUBLIC_DIR, 'style.css'), 'utf8');
const TITLE = 'Утиная почта';

/** An envelope on duck yellow, inlined so that a standalone file keeps it. */
const FAVICON = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="#ffc83d"/>' +
    '<path d="M6 10h20v13H6zM6 11l10 8 10-8" fill="none" stroke="#232627" stroke-width="2.4" stroke-linejoin="round"/></svg>',
)}`;

export interface PageContext {
  /** Prefix of image URLs. */
  assets: string;
  /** False for a standalone file: no links to other pages and no run button. */
  navigation: boolean;
  /** Shows the manual run button. */
  canRun: boolean;
  /** The manual run asks for a token. */
  needsToken: boolean;
  demo: boolean;
}

type Section = 'latest' | 'archive' | null;

function navigation(context: PageContext, section: Section): SafeHtml | null {
  if (!context.navigation) return null;
  const link = (name: Section, href: string, text: string): SafeHtml =>
    html`<a class="tab" href="${href}"${name === section ? html` aria-current="page"` : null}>${text}</a>`;
  return html`<nav class="menu" aria-label="Разделы">
    ${link('latest', '/', 'Свежая почта')} ${link('archive', '/archive', 'Архив')}
    ${context.canRun
      ? html`<form method="post" action="/run">
          ${context.needsToken
            ? html`<input class="token" type="password" name="token" required placeholder="Ключ запуска" aria-label="Ключ запуска" />`
            : null}
          <button class="button" type="submit">Проверить сейчас</button>
        </form>`
      : null}
  </nav>`;
}

interface Frame {
  title: string;
  /** Number and date of the issue shown under the title. */
  edition?: string;
  section: Section;
}

function document(context: PageContext, { title, edition, section }: Frame, body: SafeHtml): string {
  const page = html`<html lang="ru">
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <meta name="color-scheme" content="light dark" />
      <meta name="description" content="Что сторонние авторы пишут и снимают о Butcher Hero" />
      <title>${title} · ${TITLE}</title>
      <link rel="icon" href="${FAVICON}" />
      <style>
        ${trusted(STYLE.replaceAll('__ASSETS__', context.assets))}
      </style>
    </head>
    <body>
      <picture class="backdrop">
        <source srcset="${context.assets}/backdrop-day.webp" media="(prefers-color-scheme: light)" />
        <img src="${context.assets}/backdrop-night.webp" alt="" width="1536" height="1024" />
      </picture>
      <a class="skip" href="#content">К новостям</a>
      <header class="masthead">
        <img class="mascots" src="${context.assets}/mascots.webp" alt="Утка в кепке шепчет новости мопсу в очках" width="480" height="480" />
        <div>
          <p class="title">${TITLE}</p>
          <p class="subtitle">Новости о Butcher Hero за день</p>
          ${edition ? html`<p class="edition">${edition}</p>` : null}
        </div>
        ${navigation(context, section)}
      </header>
      <div class="sheet">
        ${context.demo ? html`<p class="demo">Демо-режим: сохранённые данные и готовые выжимки, ключи не нужны.</p>` : null}
        <main id="content">${body}</main>
        <footer>Утка носит, мопс сортирует. Выжимки пишет ИИ, сверяйте с оригиналами.</footer>
      </div>
    </body>
  </html>`;
  return `<!doctype html>\n${page.value}\n`;
}

/** Cards after the main ones: a link to the full view, or a fold in a standalone file. */
function remaining(context: PageContext, cards: Card[], date: string, all: boolean): SafeHtml | null {
  if (!cards.length) return null;
  const list = cards.map((entry) => card(entry, date));
  const label = `ещё ${cards.length}`;
  if (!context.navigation) return html`<details class="fold rest"><summary>${label}</summary>${list}</details>`;
  if (!all) return html`<p class="paging"><a class="button" href="?all=1#rest">${label}</a></p>`;
  return html`<div id="rest">${list}</div>
    <p class="paging"><a class="button" href="?">Только главное</a></p>`;
}

/** `all` is the full view of the issue; otherwise only the most important cards are on the page. */
export function issuePage(context: PageContext, issue: Issue, number: number, all = false): string {
  const ranked = rankCards(issue.cards);
  const main = ranked.slice(0, MAIN_CARDS);
  const feed = html`<div class="feed">
    ${main.map((entry, i) => card(entry, issue.date, i === 0))}
    ${remaining(context, ranked.slice(MAIN_CARDS), issue.date, all)}
    ${queue(issue.queued)} ${sources(issue.checks, context.demo)} ${excluded(issue.excluded)}
    <p class="note updated">Выпуск обновлён ${dateTime(issue.updatedAt)}</p>
  </div>`;
  const body = html`
    <h1 class="visually-hidden">Выпуск за ${issueDateName(issue.date)}</h1>
    ${trouble(issue, context.assets)} ${verdict(issue, context.assets, context.demo)}
    ${main.length ? html`<div class="spread">${highlights(main.slice(0, HIGHLIGHTS))} ${feed}</div>` : feed}
  `;
  const frame: Frame = {
    title: `Выпуск ${issue.date}`,
    edition: `№ ${number} · ${issueDateName(issue.date)}`,
    section: 'latest',
  };
  return document(context, frame, body);
}

export function archivePage(context: PageContext, dates: string[]): string {
  const list = dates.length
    ? html`<ul class="archive">
        ${dates.map(
          (date, i) => html`<li>
            <a class="source" href="/issue/${date}">№ ${dates.length - i} · ${issueDateName(date)}</a>
          </li>`,
        )}
      </ul>`
    : html`<p>Выпусков пока нет.</p>`;
  return document(context, { title: 'Архив', section: 'archive' }, html`<h1>Архив</h1>${list}`);
}

/** Page with a single message: empty database, missing page, rejected run. */
export function messagePage(context: PageContext, heading: string, text: string): string {
  const body = html`<section class="scene verdict">
    ${picture(context.assets, 'empty', 'Мопс спит над пустым листом, утка вытряхивает пустую сумку')}
    <div>
      <h1>${heading}</h1>
      <p>${text}</p>
    </div>
  </section>`;
  return document(context, { title: heading, section: null }, body);
}
