import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { authApi } from '../api';
import { UNAUTHORIZED } from '../api/statusCodes';

const AuthContext = createContext(null);

function toUser(data) {
  if (!data) return null;
  let user = { email: data.email, isVerified: Boolean(data.is_verified) };
  // #155: only present once the student has set one on the Profile page.
  if (data.display_name) user = { ...user, displayName: data.display_name };
  // #114: the organisation they joined through an invite; the profile shows an "Org" badge.
  if (data.organisation_name) user = { ...user, organisationName: data.organisation_name };
  return data.is_admin ? { ...user, isAdmin: true } : user;
}

/*
 * #180: what the screens can do to the session, built once per provider (so each action keeps the
 * same identity between renders, as the useCallback functions did). applyUser(user) records who is
 * signed in; setLoggedOut marks an explicit log out.
 */
function sessionActions(applyUser, setLoggedOut) {
  // Every way of signing in (sign-up, log in, Google, a new password) ends the same way.
  async function signIn(request) {
    const signedIn = toUser(await request);
    setLoggedOut(false);
    applyUser(signedIn);
    return signedIn;
  }

  return {
    signUp: async (credentials) => signIn(authApi.signUp(credentials)),
    logIn: async (credentials) => signIn(authApi.logIn(credentials)),
    // #158: the admin sign-in page uses the dedicated admin route.
    adminLogIn: async (credentials) => signIn(authApi.adminLogIn(credentials)),
    // #9: saving a new password also signs the student in.
    resetPassword: async (input) => signIn(authApi.resetPassword(input)),

    // #10: the real API leaves the page for Google and never resolves; the mock resolves with
    // { redirect_to } for its pretend account chooser. Nobody is signed in at this point.
    continueWithGoogle: (options) => authApi.continueWithGoogle(options),

    // #10 (mock only): the account picked on the mock chooser, standing in for the backend callback.
    async finishGoogleSignIn(choice) {
      const data = await authApi.finishGoogleSignIn(choice);
      const signedIn = toUser(data);
      setLoggedOut(false);
      applyUser(signedIn);
      return { user: signedIn, isNew: Boolean(data?.is_new) };
    },

    // Ask the backend again, e.g. after the activation link was opened in another tab. A 401 means
    // nobody is signed in any more; other errors (offline) keep the student as they were.
    async refreshUser() {
      try {
        const current = toUser(await authApi.getCurrentUser());
        applyUser(current);
        return current;
      } catch (error) {
        if (error?.status !== UNAUTHORIZED) throw error;
        applyUser(null);
        return null;
      }
    },

    // #155: saved to the account (PATCH /auth/me); the checklist greets the student with it.
    async updateDisplayName(displayName) {
      const updated = toUser(await authApi.updateProfile({ displayName }));
      applyUser(updated);
      return updated;
    },

    async logOut() {
      try {
        await authApi.logOut();
      } finally {
        setLoggedOut(true);
        applyUser(null);
      }
    },

    async verifyEmail(token) {
      const verified = toUser(await authApi.verifyEmail(token));
      // Re-read the session: the link may be opened signed out, or signed in as someone else.
      const current = await authApi.getCurrentUser().catch(() => null);
      applyUser(toUser(current));
      return verified;
    },
  };
}

/**
 * Holds the signed-in student. On load it asks the backend who is signed in (the session cookie
 * survives a browser restart only with "Remember me"), so the checklist is there on any device.
 */
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  // True after an explicit log out, so the next log in starts on the checklist again.
  const [loggedOut, setLoggedOut] = useState(false);
  // Bumped by every action that changes who is signed in, so a slower earlier session check
  // can't overwrite the result (e.g. log in or verify while the first check is still running).
  const version = useRef(0);

  const applyUser = useCallback((nextUser) => {
    version.current += 1;
    setUser(nextUser);
    setLoading(false);
  }, []);

  useEffect(() => {
    const startedAt = version.current;
    const isCurrent = () => version.current === startedAt;
    authApi
      .getCurrentUser()
      .then((data) => isCurrent() && applyUser(toUser(data)))
      .catch(() => isCurrent() && applyUser(null));
    return () => {
      version.current += 1;
    };
  }, [applyUser]);

  const actions = useMemo(() => sessionActions(applyUser, setLoggedOut), [applyUser]);
  const value = useMemo(() => ({ user, loading, loggedOut, ...actions }), [user, loading, loggedOut, actions]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside <AuthProvider>');
  return context;
}
