import { decodeEntities } from './text.ts';

/** A minimal reader for the flat RSS and Atom feeds the sources return. */
export function blocks(xml: string, tag: string): string[] {
  return [...xml.matchAll(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'g'))].map((m) => m[1] ?? '');
}

/** Text of the first such element, CDATA unwrapped and entities decoded. */
export function field(xml: string, tag: string): string {
  const inner = blocks(xml, tag)[0]?.trim() ?? '';
  const cdata = inner.match(/^<!\[CDATA\[([\s\S]*)\]\]>$/);
  return cdata ? (cdata[1] ?? '') : decodeEntities(inner);
}
