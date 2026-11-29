import { describe, expect, it } from 'vitest';
import {
  ADDRESS_MAX_LENGTH,
  ADDRESS_SIN_REFUSAL,
  ADDRESS_TOO_SHORT,
  addressError,
  wantsSuggestions,
} from './address';

// #15: the same limits as PUT /api/v1/profile/address, checked after trimming.
describe('address rules (#15)', () => {
  it.each([
    ['ab', ADDRESS_TOO_SHORT],
    ['  ab  ', ADDRESS_TOO_SHORT],
    ['abc', null],
    ['a'.repeat(ADDRESS_MAX_LENGTH), null],
  ])('%j -> %j', (text, expected) => {
    expect(addressError(text)).toBe(expected);
  });

  it('refuses more than 255 characters', () => {
    expect(addressError('a'.repeat(ADDRESS_MAX_LENGTH + 1))).toMatch(/255/);
  });

  it('refuses a SIN', () => {
    expect(addressError('046 454 286 Barrington St')).toBe(ADDRESS_SIN_REFUSAL);
  });

  it.each([
    ['ab', false],
    ['  ab ', false],
    ['abc', true],
    ['046-454-286', false],
  ])('suggestions for %j: %s', (query, expected) => {
    // From the 3rd character; a SIN is never sent to the search.
    expect(wantsSuggestions(query)).toBe(expected);
  });
});
