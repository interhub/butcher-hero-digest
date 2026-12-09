import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canonicalUrl } from '../src/dedupe/canonicalUrl.ts';

const same = (forms: string[], expected: string) => {
  for (const form of forms) assert.equal(canonicalUrl(form), expected, form);
};

test('all YouTube link forms lead to one key', () => {
  same(
    [
      'https://www.youtube.com/watch?v=abc123DEF45&t=30s&feature=share',
      'https://youtu.be/abc123DEF45?si=xyz',
      'https://m.youtube.com/shorts/abc123DEF45',
      'https://www.youtube.com/embed/abc123DEF45',
    ],
    'https://youtube.com/watch?v=abc123DEF45',
  );
});

test('Reddit thread forms lead to one key and a comment stays separate', () => {
  same(
    [
      'https://www.reddit.com/r/ButcherHeroOfficial/comments/1ygntlh/what_does_shock_do/',
      'https://old.reddit.com/r/ButcherHeroOfficial/comments/1ygntlh/?utm_source=share',
      'https://redd.it/1ygntlh',
    ],
    'https://reddit.com/comments/1ygntlh',
  );
  assert.equal(
    canonicalUrl('https://www.reddit.com/r/ButcherHeroOfficial/comments/1ygntlh/what_does_shock_do/19tvd8k/'),
    'https://reddit.com/comments/1ygntlh/_/19tvd8k',
  );
});

test('tracking parameters, fragments and trailing slashes are removed from site links', () => {
  same(
    ['http://www.example.com/news/hero/?utm_medium=x&id=5#top', 'https://example.com/news/hero?id=5&fbclid=1'],
    'https://example.com/news/hero?id=5',
  );
});

test('twitter.com and x.com posts share a key', () => {
  same(['https://twitter.com/someone/status/123?s=20', 'https://x.com/someone/status/123'], 'https://x.com/i/status/123');
});
