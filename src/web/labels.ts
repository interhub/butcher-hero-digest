import type { ClaimLabel, ExclusionReason, MaterialKind, Platform } from '../domain/types.ts';

export const KIND_NAMES: Record<MaterialKind, string> = {
  news: 'Новость',
  article: 'Статья',
  review: 'Обзор',
  guide: 'Гайд',
  video: 'Видео',
  discussion: 'Обсуждение',
  bug_report: 'Сообщение об ошибке',
};

export const PLATFORM_NAMES: Record<Platform, string> = {
  reddit: 'Reddit',
  youtube: 'YouTube',
  x: 'X',
  web: 'Сайт',
};

/** Order in which claims are grouped: checked facts first, then everything unconfirmed. */
export const CLAIM_GROUPS: { label: ClaimLabel; stamp: string; note: string }[] = [
  { label: 'fact', stamp: 'ФАКТ', note: 'подтверждено студией или двумя независимыми публикациями' },
  { label: 'bug', stamp: 'БАГ', note: 'сообщают об ошибке' },
  { label: 'opinion', stamp: 'МНЕНИЕ', note: 'оценка автора' },
  { label: 'author_says', stamp: 'СО СЛОВ АВТОРА', note: 'студия это не подтверждала' },
];

export const REASON_NAMES: Record<ExclusionReason, string> = {
  official: 'Канал студии',
  repost: 'Перепост',
  unrelated: 'Не про эту игру',
};

const DETAILS: [RegExp, (match: RegExpMatchArray) => string][] = [
  [/^official account: (.*)$/, (m) => `аккаунт студии: ${m[1]}`],
  [/^official domain or channel$/, () => 'адрес сайта или канала студии'],
  [/^link to an official post without own material$/, () => 'ссылка на пост студии без своего текста'],
  [/^same title as an official post$/, () => 'тот же заголовок, что у поста студии'],
  [/^repeats official text \((\d+)% copied\)$/, (m) => `повторяет текст студии, совпадает ${m[1]}%`],
  [/^same-named subject: "(.*)"$/, (m) => `речь о другом: «${m[1]}»`],
  [/^game name not mentioned$/, () => 'название игры не упомянуто'],
  [/^game name without game context$/, () => 'название есть, но текст не об игре'],
];

/** Russian wording of a filter explanation; unknown explanations are shown as they are. */
export function exclusionDetail(detail: string): string {
  for (const [pattern, translate] of DETAILS) {
    const match = detail.match(pattern);
    if (match) return translate(match);
  }
  return detail;
}

function format(value: string | Date, options: Intl.DateTimeFormatOptions): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat('ru-RU', options).format(date);
}

export function shortDate(iso: string): string {
  return format(iso, { day: 'numeric', month: 'long' });
}

export function dateTime(iso: string): string {
  return format(iso, { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
}

/** `date` is an issue date, YYYY-MM-DD in local time. */
export function issueDateName(date: string): string {
  return format(`${date}T12:00:00`, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

export function shorten(text: string, limit = 160): string {
  const line = text.replace(/\s+/g, ' ').trim();
  return line.length > limit ? `${line.slice(0, limit - 1).trimEnd()}…` : line;
}
