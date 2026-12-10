import { createHash, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { join } from 'node:path';
import type { Database } from '../db/database.ts';
import { getIssue, listIssueDates } from '../db/issues.ts';
import { archivePage, issuePage, messagePage, PUBLIC_DIR, type PageContext } from './page.ts';
import type { RunGate } from './runGate.ts';

export interface AppOptions {
  db: Database;
  gate: RunGate;
  allowManualRun: boolean;
  /** Secret required to start a manual run, null when the button is open to everyone. */
  runToken: string | null;
  demo: boolean;
}

const MAX_BODY = 4096;

const SECURITY_HEADERS = {
  'content-security-policy':
    "default-src 'none'; style-src 'unsafe-inline'; font-src 'self'; img-src 'self' data:; form-action 'self'; base-uri 'none'",
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
};

/** Value of the token field of the submitted form. Large bodies are ignored. */
async function submittedToken(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size <= MAX_BODY) chunks.push(chunk);
  }
  if (size > MAX_BODY) return '';
  return new URLSearchParams(Buffer.concat(chunks).toString('utf8')).get('token') ?? '';
}

/** Constant time comparison; hashing gives both sides the same length. */
function sameSecret(given: string, expected: string): boolean {
  const digest = (value: string): Buffer => createHash('sha256').update(value).digest();
  return timingSafeEqual(digest(given), digest(expected));
}

function send(response: ServerResponse, status: number, type: string, body: string | Buffer, headers = {}): void {
  response.writeHead(status, { ...SECURITY_HEADERS, 'content-type': type, ...headers });
  response.end(body);
}

const sendPage = (response: ServerResponse, status: number, page: string): void =>
  send(response, status, 'text/html; charset=utf-8', page, { 'cache-control': 'no-store' });

async function sendArt(response: ServerResponse, name: string): Promise<boolean> {
  if (!/^[a-z0-9-]+\.(webp|woff2)$/.test(name)) return false;
  const file = await readFile(join(PUBLIC_DIR, 'art', name)).catch(() => null);
  if (!file) return false;
  send(response, 200, name.endsWith('.woff2') ? 'font/woff2' : 'image/webp', file, { 'cache-control': 'public, max-age=86400' });
  return true;
}

/** Browsers mark requests sent by another site; those must not start a run. */
function isCrossSite(request: IncomingMessage): boolean {
  return request.headers['sec-fetch-site'] === 'cross-site';
}

export function createApp({ db, gate, allowManualRun, runToken, demo }: AppOptions): Server {
  const needsToken = runToken !== null;
  const context: PageContext = { assets: '/art', navigation: true, canRun: allowManualRun, needsToken, demo };

  const notFound = (response: ServerResponse): void =>
    sendPage(response, 404, messagePage(context, 'Страницы нет', 'Такого выпуска или адреса не существует.'));

  const showIssue = (response: ServerResponse, date: string, all: boolean): void => {
    const issue = getIssue(db, date);
    if (!issue) return notFound(response);
    const dates = listIssueDates(db);
    const view = { ...context, canRun: context.canRun && date === dates[0] };
    sendPage(response, 200, issuePage(view, issue, dates.length - dates.indexOf(date), all));
  };

  const runNow = async (request: IncomingMessage, response: ServerResponse): Promise<void> => {
    const reject = (status: number, heading: string, text: string): void =>
      sendPage(response, status, messagePage(context, heading, text));
    if (!allowManualRun) return reject(403, 'Ручной запуск выключен', 'Выпуск соберётся по расписанию.');
    if (isCrossSite(request)) return reject(403, 'Запрос отклонён', 'Запуск возможен только с этой страницы.');
    if (runToken !== null && !sameSecret(await submittedToken(request), runToken)) {
      return reject(403, 'Неверный ключ запуска', 'Выпуск не пересобирался.');
    }

    const started = gate.tryStart();
    if (!started) return reject(409, 'Проверка уже идёт', 'Подождите немного и обновите свежий выпуск.');
    await started;
    send(response, 303, 'text/plain; charset=utf-8', '', { location: '/' });
  };

  const route = async (request: IncomingMessage, response: ServerResponse): Promise<void> => {
    const { pathname, searchParams } = new URL(request.url ?? '/', 'http://localhost');
    const all = searchParams.get('all') === '1';

    if (pathname === '/run') {
      if (request.method === 'POST') return runNow(request, response);
      return send(response, 405, 'text/plain; charset=utf-8', 'Method Not Allowed', { allow: 'POST' });
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return send(response, 405, 'text/plain; charset=utf-8', 'Method Not Allowed', { allow: 'GET, HEAD' });
    }

    if (pathname === '/health') return send(response, 200, 'application/json', '{"status":"ok"}');
    if (pathname === '/') {
      const [latest] = listIssueDates(db);
      if (latest) return showIssue(response, latest, all);
      return sendPage(response, 200, messagePage(context, 'Первое письмо ещё в пути', 'Загляните чуть позже.'));
    }
    if (pathname === '/archive') return sendPage(response, 200, archivePage(context, listIssueDates(db)));
    const date = pathname.match(/^\/issue\/(\d{4}-\d{2}-\d{2})$/)?.[1];
    if (date) return showIssue(response, date, all);
    if (pathname.startsWith('/art/') && (await sendArt(response, pathname.slice('/art/'.length)))) return;
    notFound(response);
  };

  return createServer((request, response) => {
    route(request, response).catch((error: unknown) => {
      console.error(error);
      if (response.headersSent) return response.end();
      sendPage(response, 500, messagePage(context, 'Что-то сломалось', 'Подробности записаны в журнал сервера.'));
    });
  });
}
