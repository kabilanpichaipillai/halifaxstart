import { describe, expect, it } from 'vitest';
import { logIn, logOut, SEEDED_EMAIL, SEEDED_PASSWORD } from './mockAuthApi';
import {
  getNotificationSettings,
  unsubscribe,
  unsubscribeTokenFor,
  updateNotificationSettings,
} from './mockNotificationsApi';

const ALL_ON = {
  deadline_reminders: true,
  next_step_emails: true,
  weekly_summary: true,
};
const signIn = () => logIn({ email: SEEDED_EMAIL, password: SEEDED_PASSWORD, rememberMe: false });

describe('mock notifications API (#185)', () => {
  it('starts with every switch on', async () => {
    await signIn();

    expect(await getNotificationSettings()).toEqual(ALL_ON);
  });

  it('saves one switch and keeps it for the next visit', async () => {
    await signIn();

    expect(await updateNotificationSettings({ deadline_reminders: false })).toEqual({
      ...ALL_ON,
      deadline_reminders: false,
    });
    expect(await getNotificationSettings()).toEqual({
      ...ALL_ON,
      deadline_reminders: false,
    });
  });

  it.each([[{ weekly_summary: null }], [{ weekly_summary: 'no' }], [{ sms: true }]])(
    'refuses %j with 422, like the backend',
    async (changes) => {
      await signIn();

      await expect(updateNotificationSettings(changes)).rejects.toMatchObject({
        status: 422,
      });
      expect(await getNotificationSettings()).toEqual(ALL_ON);
    },
  );

  it('needs a signed-in student (401)', async () => {
    await signIn();
    await logOut();

    await expect(getNotificationSettings()).rejects.toMatchObject({
      status: 401,
    });
  });
});

describe('mock one-click unsubscribe (#186)', () => {
  it('turns off that email type for the token’s student, signed out', async () => {
    const token = unsubscribeTokenFor(SEEDED_EMAIL);

    expect(await unsubscribe(token, 'weekly_summary')).toEqual({ type: 'weekly_summary' });

    await signIn();
    expect(await getNotificationSettings()).toEqual({ ...ALL_ON, weekly_summary: false });
  });

  it('keeps the same token for a student', () => {
    expect(unsubscribeTokenFor(SEEDED_EMAIL)).toBe(unsubscribeTokenFor(SEEDED_EMAIL));
  });

  it('refuses a wrong token with 404', async () => {
    await expect(unsubscribe('not-a-token', 'weekly_summary')).rejects.toMatchObject({
      status: 404,
    });
  });

  it('refuses an unknown email type with 422', async () => {
    const token = unsubscribeTokenFor(SEEDED_EMAIL);

    await expect(unsubscribe(token, 'sms')).rejects.toMatchObject({ status: 422 });
  });
});
