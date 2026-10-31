import { describe, expect, it } from 'vitest';
import { safeWebsiteUrl, toMailtoHref } from './consulate';

describe('safeWebsiteUrl', () => {
  it.each([
    ['https://example.org/india', 'https://example.org/india'],
    ['http://example.org', 'http://example.org/'],
  ])('keeps %s', (url, expected) => {
    expect(safeWebsiteUrl(url)).toBe(expected);
  });

  it.each(['javascript:alert(1)', 'data:text/html,hi', 'ftp://example.org', 'not a url', ''])(
    'drops %s',
    (url) => {
      expect(safeWebsiteUrl(url)).toBeNull();
    },
  );
});

describe('toMailtoHref', () => {
  it('builds a mailto: link and escapes anything that could add headers', () => {
    expect(toMailtoHref('consular@example.org')).toBe('mailto:consular@example.org');
    expect(toMailtoHref('a@example.org?bcc=x@evil.test')).toBe(
      'mailto:a@example.org%3Fbcc%3Dx%40evil.test',
    );
  });
});
