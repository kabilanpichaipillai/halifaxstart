// #181: moved from src/emergency to utils, as a plain helper shared components use.

// North American numbers: 10 digits, or 11 starting with the country code 1.
const LOCAL_DIGITS = 10;
const WITH_COUNTRY_CODE_DIGITS = 11;
/** `tel:` link that dials on a phone: 10-digit North American numbers get +1, short codes stay as is. */
export function toTelHref(phone) {
  const digits = phone.replace(/\D/g, '');
  if (phone.trim().startsWith('+')) return `tel:+${digits}`;
  if (digits.length === LOCAL_DIGITS) return `tel:+1${digits}`;
  if (digits.length === WITH_COUNTRY_CODE_DIGITS && digits.startsWith('1')) return `tel:+${digits}`;
  return `tel:${digits}`;
}
