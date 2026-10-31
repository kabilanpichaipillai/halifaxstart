import { signUp, verifyEmail } from '../api/mockAuthApi';

/** Signs up a new student and opens their activation link, so the app lets them in. */
export async function signUpActivated({ email, password = 'abcd1234' }) {
  await signUp({ email, password });
  const line = console.info.mock.calls.map(([text]) => text).at(-1);
  await verifyEmail(line.match(/verify-email\?token=([0-9a-f]+)/)[1]);
}
