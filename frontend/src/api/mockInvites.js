import { readStorage, removeStorage, writeStorage } from '../utils/storage';

/*
 * #114: the invites the mock admin API hands out, kept in this browser's storage so the mock
 * sign-up can check them (the real backend keeps them in the organisation_invites table).
 */

const INVITES_KEY = 'hfx.mock.orgInvites';

function readInvites() {
  try {
    return JSON.parse(readStorage(localStorage, INVITES_KEY)) ?? {};
  } catch {
    return {};
  }
}

export function saveMockInvite(token, invite) {
  writeStorage(localStorage, INVITES_KEY, JSON.stringify({ ...readInvites(), [token]: invite }));
}

/** The invite for this link, or null when it is unknown, used or past its seven days. */
export function findUsableMockInvite(token) {
  const invite = readInvites()[token];
  if (!invite || invite.acceptedAt || invite.expiresAt <= Date.now()) return null;
  return invite;
}

export function acceptMockInvite(token) {
  const invites = readInvites();
  if (invites[token]) {
    writeStorage(
      localStorage,
      INVITES_KEY,
      JSON.stringify({ ...invites, [token]: { ...invites[token], acceptedAt: Date.now() } }),
    );
  }
}

export function resetMockInvites() {
  removeStorage(localStorage, INVITES_KEY);
}
