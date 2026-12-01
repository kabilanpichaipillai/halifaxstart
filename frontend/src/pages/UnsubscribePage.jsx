import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ApiError, notificationsApi } from '../api';
import GuestLayout from '../components/GuestLayout';
import Loader from '../components/Loader';
import { NOT_FOUND, UNPROCESSABLE } from '../api/statusCodes';

// #186: the "Turn off ..." link in an email footer. No sign-in: the token says whose switch it is.
const TURNED_OFF = {
  deadline_reminders: 'You won’t get deadline reminder emails any more.',
  next_step_emails: 'You won’t get next-step emails any more.',
  weekly_summary: 'You won’t get the weekly summary any more.',
};

function isBrokenLink(error) {
  return error instanceof ApiError && (error.status === NOT_FOUND || error.status === UNPROCESSABLE);
}

function ManageLink() {
  // Signed out, this goes through sign-in first and then to the page.
  return (
    <Link className="button button--secondary screen__action" to="/settings/notifications">
      Manage all notifications
    </Link>
  );
}

function Result({ state, type, onRetry }) {
  if (state === 'done') {
    return (
      <>
        <h1 className="screen__title">You’re unsubscribed</h1>
        <p className="screen__text">{TURNED_OFF[type]}</p>
        <p className="screen__text screen__text--muted">You can turn it back on at any time.</p>
        <ManageLink />
      </>
    );
  }
  if (state === 'invalid') {
    return (
      <>
        <h1 className="screen__title">This link doesn’t work</h1>
        <p className="screen__text">
          It may be incomplete or out of date. You can still choose your emails in your notification
          settings.
        </p>
        <ManageLink />
      </>
    );
  }
  return (
    <>
      <h1 className="screen__title">We couldn’t unsubscribe you</h1>
      <p className="alert alert--error" role="alert">
        Check your connection and try again.
      </p>
      <button type="button" className="button screen__action" onClick={onRetry}>
        Try again
      </button>
    </>
  );
}

export default function UnsubscribePage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token');
  const type = searchParams.get('type');
  const complete = Boolean(token) && Object.hasOwn(TURNED_OFF, type ?? '');
  const [state, setState] = useState(complete ? 'working' : 'invalid');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!complete) return undefined;
    // Turning a switch off twice is harmless, so StrictMode's second run needs no guard.
    let active = true;
    notificationsApi
      .unsubscribe(token, type)
      .then(() => active && setState('done'))
      .catch((error) => active && setState(isBrokenLink(error) ? 'invalid' : 'failed'));
    return () => {
      active = false;
    };
  }, [complete, token, type, attempt]);

  function retry() {
    setState('working');
    setAttempt((n) => n + 1);
  }

  return (
    <GuestLayout>
      {state === 'working' ? (
        <Loader label="Unsubscribing…" />
      ) : (
        <Result state={state} type={type} onRetry={retry} />
      )}
    </GuestLayout>
  );
}
