import type { ExcludedItem, Issue, Item, SourceCheck } from '../domain/types.ts';
import { stamp, syntheticLabel } from './card.ts';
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

  return html`<section class="box trouble">
    ${picture(assets, 'failure', 'Утка держит оборванный провод, мопс ищет письма')}
    <h2>${heading}</h2>
    ${quota ? html`<p>Новые материалы ждут выжимки, прежние карточки на месте.</p>` : null}
    ${unset ? html`<p>Выжимок нет, найденные материалы ждут в очереди ссылками.</p>` : null}
    ${broken ? html`<p><strong>Не все выжимки сделаны.</strong> Остальные доделает следующий запуск.</p>` : null}
    ${(quota || unset || broken) && issue.aiNote ? html`<p class="note">${shorten(issue.aiNote)}</p>` : null}
    ${failed.length
      ? html`<h3>Не проверены источники</h3>
          <p>${stamp('НЕ ПРОВЕРЕНО')}</p>
          <ul>
            ${failed.map(
              (check) => html`<li><strong>${check.title}</strong>: ${shorten(check.error ?? 'причина неизвестна')}</li>`,
            )}
          </ul>`
      : null}
  </section>`;
}

export function verdict(issue: Issue, assets: string, demo: boolean): SafeHtml | null {
  if (issue.verdict === 'no_new_publications') {
    return html`<section class="box verdict">
      ${picture(assets, 'empty', 'Мопс дремлет над пустой газетой, утка вытряхивает пустую сумку')}
      <h2>Новых публикаций нет</h2>
      <p>
        ${demo
          ? 'Проверка разыграна на сохранённых данных: все источники ответили, очередь пуста.'
          : 'Все живые источники проверены, очередь пуста.'}
      </p>
    </section>`;
  }
  if (issue.verdict === 'incomplete') {
    return html`<section class="box verdict">
      <h2>Проверка неполная</h2>
      <p>Новых материалов не видно, но не все источники удалось проверить. Это не окончательный ответ.</p>
    </section>`;
  }
  return null;
}

function itemLine(item: Item): SafeHtml {
  const meta = [PLATFORM_NAMES[item.platform], item.author, shortDate(item.publishedAt)].filter(Boolean);
  return html`${externalLink(item.url, item.title || item.url, 'original')}
    <span class="note">${meta.join(' · ')}</span> ${item.synthetic ? syntheticLabel() : null}`;
}

export function queue(items: Item[]): SafeHtml | null {
  if (!items.length) return null;
  return html`<section class="box queue">
    <h2>Ждут выжимки: ${items.length}</h2>
    <p>Материалы найдены, но ИИ их ещё не разобрал.</p>
    <ul>
      ${items.map((item) => html`<li>${itemLine(item)}</li>`)}
    </ul>
  </section>`;
}

function checkState(check: SourceCheck, demo: boolean): SafeHtml {
  if (check.status === 'failed') {
    return html`${stamp('НЕ ПРОВЕРЕНО')} <span>${shorten(check.error ?? 'причина неизвестна')}</span>`;
  }
  const state = demo ? 'сохранённые данные' : check.status === 'ok' ? 'проверено вживую' : 'только сохранённые данные';
  return html`<span class="state">${state}</span> <span class="note">получено материалов: ${check.found}</span>`;
}

export function sources(checks: SourceCheck[], demo: boolean): SafeHtml | null {
  if (!checks.length) return null;
  return html`<section class="sources">
    <h2>Проверка источников</h2>
    <ul>
      ${checks.map(
        (check) => html`<li class="check check-${check.status}">
          <strong>${check.title}</strong>
          <div>${checkState(check, demo)}</div>
          <span class="note">${dateTime(check.checkedAt)}</span>
        </li>`,
      )}
    </ul>
  </section>`;
}

export function excluded(items: ExcludedItem[]): SafeHtml | null {
  if (!items.length) return null;
  return html`<details class="excluded">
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
