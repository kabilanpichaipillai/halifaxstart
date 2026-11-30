// #180: the admin list pages' filters as small named checks, so a page combines them with && instead
// of one long condition. Each check lets everything through while its filter is unset.

/** The search (already trimmed and lower case) is empty or found in one of the fields. */
export function matchesText(search, ...fields) {
  return !search || fields.some((field) => field.toLowerCase().includes(search));
}

/** Nothing is picked in a drop-down, or the item has the picked value. */
export function matchesChoice(picked, value) {
  return !picked || value === picked;
}

/** status is 'all', 'active' or 'inactive' (the Status drop-down). */
export function matchesStatus(item, status) {
  return status === 'all' || (status === 'active') === item.is_active;
}

/** audience is '' (everyone and every school), 'everyone' (Halifax-wide rows) or a school id. */
export function matchesAudience(contact, audience) {
  if (!audience) return true;
  return audience === 'everyone' ? contact.school_id === null : String(contact.school_id) === audience;
}
