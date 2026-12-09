const TRACKING_PARAMS = /^(utm_.*|fbclid|gclid|yclid|si|ref|ref_src|ref_url|share_id|feature|igshid|mc_cid|mc_eid)$/;
const HOST_PREFIX = /^(www|m|old|new|np|amp|mobile)\./;

export function parseUrl(raw: string): URL {
  const url = new URL(raw);
  url.hostname = url.hostname.toLowerCase().replace(HOST_PREFIX, '');
  return url;
}

function youtubeVideoId(url: URL): string | null {
  if (url.hostname === 'youtu.be') return url.pathname.split('/')[1] || null;
  if (url.hostname !== 'youtube.com') return null;
  if (url.pathname === '/watch') return url.searchParams.get('v');
  return url.pathname.match(/^\/(?:shorts|embed|live|v)\/([\w-]+)/)?.[1] ?? null;
}

/** A thread and each of its comments are separate materials. */
function redditKey(url: URL): string | null {
  if (url.hostname === 'redd.it') return `https://reddit.com/comments/${url.pathname.split('/')[1]}`;
  if (url.hostname !== 'reddit.com') return null;
  const match = url.pathname.match(/\/comments\/(\w+)(?:\/[^/]*(?:\/(\w+))?)?/);
  if (!match) return null;
  const [, thread, comment] = match;
  return `https://reddit.com/comments/${thread}${comment ? `/_/${comment}` : ''}`;
}

function xStatusKey(url: URL): string | null {
  if (url.hostname !== 'x.com' && url.hostname !== 'twitter.com') return null;
  const id = url.pathname.match(/\/status\/(\d+)/)?.[1];
  return id ? `https://x.com/i/status/${id}` : null;
}

export function canonicalUrl(raw: string): string {
  const url = parseUrl(raw);
  const videoId = youtubeVideoId(url);
  if (videoId) return `https://youtube.com/watch?v=${videoId}`;
  const social = redditKey(url) ?? xStatusKey(url);
  if (social) return social;

  const params = [...url.searchParams].filter(([name]) => !TRACKING_PARAMS.test(name));
  const query = new URLSearchParams(params.sort(([a], [b]) => a.localeCompare(b))).toString();
  const path = url.pathname.replace(/\/+$/, '');
  return `https://${url.host}${path}${query ? `?${query}` : ''}`;
}
