import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Issue } from '../domain/types.ts';
import { card } from './card.ts';
import { html, trusted, type SafeHtml } from './html.ts';
import { dateTime, issueDateName } from './labels.ts';
import { excluded, queue, sources, trouble, verdict } from './sections.ts';

export const PUBLIC_DIR = join(import.meta.dirname, '..', '..', 'public');

const STYLE = readFileSync(join(PUBLIC_DIR, 'style.css'), 'utf8');
const TITLE = 'Мясницкий вестник';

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

function document(context: PageContext, title: string, edition: string, body: SafeHtml): string {
  const nav = context.navigation
    ? html`<nav>
        <a class="button" href="/">Свежий выпуск</a>
        <a class="button" href="/archive">Архив</a>
        ${context.canRun
          ? html`<form method="post" action="/run">
              ${context.needsToken
                ? html`<input class="token" type="password" name="token" required placeholder="Ключ запуска" aria-label="Ключ запуска" />`
                : null}
              <button class="button primary" type="submit">Проверить сейчас</button>
            </form>`
          : null}
      </nav>`
    : null;

  const page = html`<html lang="ru">
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <meta name="color-scheme" content="light dark" />
      <title>${title} · ${TITLE}</title>
      <style>
        ${trusted(STYLE)}
      </style>
    </head>
    <body>
      <header class="masthead">
        <div class="brand">
          <img class="mascots" src="${context.assets}/mascots.webp" alt="Утка-репортёр шепчет мопсу-редактору" width="480" height="480" />
          <div>
            <p class="title">${TITLE}</p>
            <p class="subtitle">Ежедневный дайджест Butcher Hero</p>
          </div>
        </div>
        <p class="edition">${edition}</p>
        ${context.demo
          ? html`<p class="demo">Демо-режим: сохранённые данные и готовые выжимки, ключи не нужны.</p>`
          : null}
        ${nav}
      </header>
      <main>${body}</main>
      <footer>Редактор: мопс. Репортёр: утка. Выжимки делает ИИ, проверяйте по ссылкам на оригиналы.</footer>
    </body>
  </html>`;
  return `<!doctype html>\n${page.value}\n`;
}

export function issuePage(context: PageContext, issue: Issue, number: number): string {
  const [lead, ...rest] = issue.cards;
  const body = html`
    <h1 class="visually-hidden">Выпуск за ${issueDateName(issue.date)}</h1>
    ${trouble(issue, context.assets)} ${verdict(issue, context.assets, context.demo)}
    ${lead ? card(lead, issue.date, true) : null}
    ${rest.length ? html`<div class="columns">${rest.map((entry) => card(entry, issue.date))}</div>` : null}
    ${queue(issue.queued)} ${sources(issue.checks, context.demo)} ${excluded(issue.excluded)}
    <p class="note updated">Выпуск обновлён ${dateTime(issue.updatedAt)}</p>
  `;
  return document(context, `Выпуск ${issue.date}`, `№ ${number} · ${issueDateName(issue.date)}`, body);
}

export function archivePage(context: PageContext, dates: string[]): string {
  const list = dates.length
    ? html`<ul class="archive">
        ${dates.map(
          (date, i) => html`<li>
            <a class="original" href="/issue/${date}">№ ${dates.length - i} · ${issueDateName(date)}</a>
          </li>`,
        )}
      </ul>`
    : html`<p>Выпусков пока нет.</p>`;
  return document(context, 'Архив', 'Подшивка выпусков', html`<h1>Архив</h1>${list}`);
}

/** Page with a single message: empty database, missing page, rejected run. */
export function messagePage(context: PageContext, heading: string, text: string): string {
  const body = html`<section class="box verdict">
    <h1>${heading}</h1>
    <p>${text}</p>
  </section>`;
  return document(context, heading, 'Служебная полоса', body);
}
