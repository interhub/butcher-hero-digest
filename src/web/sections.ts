import type { Card, ExcludedItem, Issue, Item, SourceCheck } from '../domain/types.ts';
import { badge, syntheticLabel } from './card.ts';
import { externalLink, html, type SafeHtml } from './html.ts';
import { dateTime, exclusionDetail, PLATFORM_NAMES, REASON_NAMES, shortDate, shorten } from './labels.ts';

export function picture(assets: string, name: 'empty' | 'failure', alt: string): SafeHtml {
  return html`<img class="art" src="${assets}/${name}.webp" alt="${alt}" width="960" height="640" />`;
}

const failedChecks = (issue: Issue): SourceCheck[] => issue.checks.filter((check) => check.status === 'failed');

/** What could not be done in this issue: unchecked sources and missing summaries. */
export function trouble(issue: Issue, assets: string): SafeHtml | null {
  const failed = failedChecks(issue);
  const quota = issue.aiStatus === 'quota_exhausted';
  const unset = issue.aiStatus === 'not_configured';
  const broken = issue.aiStatus === 'failed';
  if (!failed.length && !quota && !unset && !broken) return null;
  const heading = quota ? 'Внимание: квота ИИ исчерпана' : unset ? 'ИИ не настроен' : 'Не всё получилось';

  return html`<section class="scene trouble">
    ${picture(assets, 'failure', 'Утка держит порванную верёвку, мопс с лупой проверяет ячейки для писем')}
    <div>
      <h2>${heading}</h2>
      ${quota ? html`<p>Новые материалы ждут выжимки, прежние карточки на месте.</p>` : null}
      ${unset ? html`<p>Выжимок нет, найденные материалы ждут в очереди ссылками.</p>` : null}
      ${broken ? html`<p><strong>Не все выжимки сделаны.</strong> Остальные доделает следующий запуск.</p>` : null}
      ${(quota || unset || broken) && issue.aiNote ? html`<p class="note">${shorten(issue.aiNote)}</p>` : null}
      ${failed.length
        ? html`<h3>Не проверены источники</h3>
            <ul class="failed">
              ${failed.map(
                (check) =>
                  html`<li>
                  ${badge('не проверено', 'unchecked')} <strong>${check.title}</strong>:
                  ${shorten(check.error ?? 'причина неизвестна')}
                </li>`,
              )}
            </ul>`
        : null}
    </div>
  </section>`;
}

export function verdict(issue: Issue, assets: string, demo: boolean): SafeHtml | null {
  if (issue.verdict === 'no_new_publications') {
    return html`<section class="scene verdict">
      ${picture(assets, 'empty', 'Мопс спит над пустым листом, утка вытряхивает пустую сумку')}
      <div>
        <h2>Новых публикаций нет</h2>
        <p>
          ${demo
            ? 'Проверка разыграна на сохранённых данных: все источники ответили, очередь пуста.'
            : 'Все живые источники проверены, очередь пуста.'}
        </p>
      </div>
    </section>`;
  }
  if (issue.verdict === 'incomplete') {
    return html`<section class="scene verdict">
      <div>
        <h2>Проверка неполная</h2>
        <p>Новых материалов не видно, но не все источники удалось проверить. Это не окончательный ответ.</p>
      </div>
    </section>`;
  }
  return null;
}

/** "Главное за день": titles of the most important cards, each leading to its card. */
export function highlights(cards: Card[]): SafeHtml {
  return html`<nav class="highlights" aria-labelledby="highlights">
    <h2 id="highlights">Главное за день</h2>
    <ul>
      ${cards.map((entry) => html`<li><a href="#card-${entry.topic_id}">${entry.title_ru}</a></li>`)}
    </ul>
  </nav>`;
}

function itemLine(item: Item): SafeHtml {
  const meta = [PLATFORM_NAMES[item.platform], item.author, shortDate(item.publishedAt)].filter(Boolean);
  return html`${externalLink(item.url, item.title || item.url, 'source')}
    <span class="note">${meta.join(' · ')}</span> ${item.synthetic ? syntheticLabel() : null}`;
}

export function queue(items: Item[]): SafeHtml | null {
  if (!items.length) return null;
  return html`<details class="fold queue">
    <summary>Ждут выжимки: ${items.length}</summary>
    <p>Материалы найдены, но ИИ их ещё не разобрал.</p>
    <ul>
      ${items.map((item) => html`<li>${itemLine(item)}</li>`)}
    </ul>
  </details>`;
}

function checkState(check: SourceCheck, demo: boolean): SafeHtml {
  if (check.status === 'failed') {
    return html`${badge('не проверено', 'unchecked')} <span>${shorten(check.error ?? 'причина неизвестна')}</span>`;
  }
  const state = demo ? 'сохранённые данные' : check.status === 'ok' ? 'проверено вживую' : 'только сохранённые данные';
  return html`<span class="state">${state}</span> <span class="note">получено материалов: ${check.found}</span>`;
}

export function sources(checks: SourceCheck[], demo: boolean): SafeHtml | null {
  if (!checks.length) return null;
  return html`<details class="fold sources">
    <summary>Проверка источников</summary>
    <ul>
      ${checks.map(
        (check) => html`<li class="check check-${check.status}">
          <strong>${check.title}</strong>
          <div>${checkState(check, demo)}</div>
          <span class="note">${dateTime(check.checkedAt)}</span>
        </li>`,
      )}
    </ul>
  </details>`;
}

export function excluded(items: ExcludedItem[]): SafeHtml | null {
  if (!items.length) return null;
  return html`<details class="fold excluded">
    <summary>Отсеяно: ${items.length}</summary>
    <ul>
      ${items.map(
        (item) => html`<li>
          <p><strong>${REASON_NAMES[item.reason]}</strong>: ${exclusionDetail(item.detail)}</p>
          ${itemLine(item)}
        </li>`,
      )}
    </ul>
  </details>`;
}
