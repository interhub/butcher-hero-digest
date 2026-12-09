/** Markup that is already safe to insert into a page. */
export class SafeHtml {
  readonly value: string;

  constructor(value: string) {
    this.value = value;
  }
}

export type Content = SafeHtml | string | number | boolean | null | undefined | Content[];

const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (char) => ENTITIES[char] ?? char);
}

function render(content: Content): string {
  if (content instanceof SafeHtml) return content.value;
  if (Array.isArray(content)) return content.map(render).join('');
  if (content === null || content === undefined || typeof content === 'boolean') return '';
  return escapeHtml(String(content));
}

/** Template tag that escapes every interpolated string. */
export function html(strings: TemplateStringsArray, ...values: Content[]): SafeHtml {
  return new SafeHtml(strings.reduce((out, part, i) => out + render(values[i - 1]) + part));
}

/** Inserts trusted markup of our own as is. */
export function trusted(markup: string): SafeHtml {
  return new SafeHtml(markup);
}

/** Returns the URL only when it is safe to link to. */
export function webUrl(raw: string): string | null {
  try {
    const url = new URL(raw);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

/** External link; anything but http and https stays plain text. */
export function externalLink(url: string, content: Content, className = 'link', label?: string): SafeHtml {
  const href = webUrl(url);
  if (!href) return html`<span class="${className}">${content}</span>`;
  const aria = label ? html` aria-label="${label}"` : '';
  return html`<a class="${className}" href="${href}" rel="noopener noreferrer" target="_blank"${aria}>${content}</a>`;
}
