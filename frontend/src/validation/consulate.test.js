import { describe, expect, it } from 'vitest';
import { validateConsulate } from './consulate';

const VALID = {
  country_code: 'BW',
  office_name: 'Embassy of Testland',
  city: 'Ottawa',
  address: '1 Test Street, Ottawa, ON K1A 0A1',
  phone: '613-555-0150',
  email: '',
  official_url: 'https://example.org/testland',
};

describe('validateConsulate (#64, A4)', () => {
  it('accepts complete details, with or without an email', () => {
    expect(validateConsulate(VALID)).toEqual({});
    expect(validateConsulate({ ...VALID, email: 'consular@example.org' })).toEqual({});
  });

  // The limits are the backend's column lengths.
  it.each([
    ['office_name', 255],
    ['city', 100],
    ['address', 255],
  ])('needs %s, up to %i characters', (field, limit) => {
    expect(validateConsulate({ ...VALID, [field]: '  ' })).toHaveProperty(field);
    expect(validateConsulate({ ...VALID, [field]: 'x'.repeat(limit) })).toEqual({});
    expect(validateConsulate({ ...VALID, [field]: 'x'.repeat(limit + 1) })).toHaveProperty(field);
  });

  it.each(['911', '613-555-0150', '+1 (613) 555-0150', '6'.repeat(30)])(
    'accepts the phone number %s',
    (phone) => {
      expect(validateConsulate({ ...VALID, phone })).toEqual({});
    },
  );

  it.each(['', '12', 'call us', '6'.repeat(31)])('refuses the phone number "%s"', (phone) => {
    expect(validateConsulate({ ...VALID, phone })).toHaveProperty('phone');
  });

  it.each(['not-an-email', 'a@b', 'a b@example.org'])('refuses the email "%s"', (email) => {
    expect(validateConsulate({ ...VALID, email })).toHaveProperty('email');
  });

  it.each(['', 'http://example.org', 'javascript:alert(1)', 'https://', 'https://exa mple.org'])(
    'refuses the website "%s"',
    (url) => {
      expect(validateConsulate({ ...VALID, official_url: url })).toHaveProperty('official_url');
    },
  );

  it.each(['', 'CA', 'ZZ'])('refuses the country "%s"', (code) => {
    expect(validateConsulate({ ...VALID, country_code: code })).toHaveProperty('country_code');
  });
});
