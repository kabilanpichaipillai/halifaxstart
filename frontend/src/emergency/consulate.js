// #64: Government of Canada directory of foreign embassies and consulates in Canada. Shown when we
// have no consulate on file for the student's home country, so the section is never empty.
export const CONSULATE_DIRECTORY_URL =
  'https://www.international.gc.ca/protocol-protocole/reps.aspx?lang=eng';

// Canadian students have no foreign consulate to call (Canada is in the onboarding country list).
export const DOMESTIC_COUNTRY_CODE = 'CA';

/** Only http(s) links are shown, so content can never inject a javascript: or other link. */
export function safeWebsiteUrl(url) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : null;
  } catch {
    return null;
  }
}

export function toMailtoHref(email) {
  return `mailto:${encodeURIComponent(email).replace('%40', '@')}`;
}
