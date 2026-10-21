import { describe, expect, it } from 'vitest';
import { toTelHref } from './phone';

describe('toTelHref', () => {
  it.each([
    ['911', 'tel:911'],
    ['811', 'tel:811'],
    ['902-494-4109', 'tel:+19024944109'],
    ['(902) 490 5020', 'tel:+19024905020'],
    ['1-888-429-8167', 'tel:+18884298167'],
    ['+44 20 7123 4567', 'tel:+442071234567'],
  ])('dials %s as %s', (phone, href) => {
    expect(toTelHref(phone)).toBe(href);
  });
});
