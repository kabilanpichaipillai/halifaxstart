import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ApiError, assistantApi } from '../api';
import { logIn, SEEDED_EMAIL, SEEDED_PASSWORD } from '../api/mockAuthApi';
import { completeOnboarding, saveOnboardingAnswers } from '../api/mockOnboardingApi';
import { MOCK_PLACES } from '../api/mockPlaces';
import { MOCK_TASK_LIBRARY } from '../api/mockTaskLibrary';
import { addDays } from '../checklist/rules';
import { renderApp } from '../test/renderApp';
import { todayInHalifax } from '../utils/dates';

const STARTERS = [
  'What do I need to bring for my SIN appointment?',
  'How do I activate my GIC?',
  'Do I need a bus pass?',
  'Where is the nearest Service Canada?',
];
const SIN_QUESTION = STARTERS[0];
const SIN_TASK = MOCK_TASK_LIBRARY.find((task) => task.slug === 'sin');
const SERVICE_CANADA = MOCK_PLACES['service-canada-halifax'];

const signIn = () => logIn({ email: SEEDED_EMAIL, password: SEEDED_PASSWORD, rememberMe: false });

// The task page needs a finished onboarding to work out which tasks apply.
async function signInOnboarded() {
  await signIn();
  await saveOnboardingAnswers(
    {
      school_id: 'DAL',
      program: null,
      arrival_date: addDays(todayInHalifax(), -10),
      home_country: 'IN',
      is_international: true,
    },
    'international',
  );
  await completeOnboarding();
}

const conversation = () => screen.findByRole('log', { name: 'Conversation' });
const questionBox = () => screen.getByRole('textbox', { name: 'Your question' });
const sendButton = () => screen.getByRole('button', { name: 'Send' });
const newConversationButton = () => screen.getByRole('button', { name: 'New conversation' });
const sourceChip = (label) => screen.findByRole('link', { name: `Source: ${label}` });

/** Makes the next question hang until release() is called, then answer as the mock would. */
function holdNextAnswer() {
  const realAsk = assistantApi.askQuestion;
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  vi.spyOn(assistantApi, 'askQuestion').mockImplementationOnce(async (question) => {
    await gate;
    return realAsk(question);
  });
  return () => release();
}

describe('Ask page (#57)', () => {
  it('shows the four starter questions when the conversation is empty', async () => {
    await signIn();
    renderApp('/ask');

    for (const text of STARTERS) {
      expect(await screen.findByRole('button', { name: text })).toBeInTheDocument();
    }
  });

  it('sends a starter question as soon as it is tapped, then shows the answer', async () => {
    const user = userEvent.setup();
    await signIn();
    renderApp('/ask');

    await user.click(await screen.findByRole('button', { name: SIN_QUESTION }));

    expect(within(await conversation()).getByText(SIN_QUESTION)).toBeInTheDocument();
    expect(await sourceChip(SIN_TASK.title)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: STARTERS[1] })).toBeNull();
  });

  it('sends a typed question with Send and clears the box', async () => {
    const user = userEvent.setup();
    await signIn();
    renderApp('/ask');

    await user.type(
      await screen.findByRole('textbox', { name: 'Your question' }),
      'Do I need a bus pass?',
    );
    await user.click(sendButton());

    expect(within(await conversation()).getByText('Do I need a bus pass?')).toBeInTheDocument();
    await waitFor(() => expect(questionBox()).toHaveValue(''));
  });

  it('sends with Enter, while Shift+Enter starts a new line', async () => {
    const user = userEvent.setup();
    await signIn();
    renderApp('/ask');
    const box = await screen.findByRole('textbox', { name: 'Your question' });

    await user.type(box, 'Do I need{Shift>}{Enter}{/Shift}');
    expect(box).toHaveValue('Do I need\n');

    await user.clear(box);
    await user.type(box, 'Do I need a bus pass?{Enter}');
    expect(within(await conversation()).getByText('Do I need a bus pass?')).toBeInTheDocument();
  });

  it.each([
    ['empty', ''],
    ['only spaces', '   '],
  ])('keeps Send disabled while the box is %s', async (_, text) => {
    const user = userEvent.setup();
    await signIn();
    renderApp('/ask');
    const box = await screen.findByRole('textbox', { name: 'Your question' });

    if (text) await user.type(box, text);

    expect(sendButton()).toBeDisabled();
  });

  it('opens the right task from its source chip', async () => {
    const user = userEvent.setup();
    await signInOnboarded();
    renderApp('/ask');

    await user.click(await screen.findByRole('button', { name: SIN_QUESTION }));
    const chip = await sourceChip(SIN_TASK.title);
    expect(chip).toHaveAttribute('href', `/tasks/${SIN_TASK.id}`);

    await user.click(chip);
    expect(
      await screen.findByRole('heading', { level: 1, name: SIN_TASK.title }),
    ).toBeInTheDocument();
  });

  it('opens the right place from its source chip', async () => {
    const user = userEvent.setup();
    await signIn();
    renderApp('/ask');

    await user.click(await screen.findByRole('button', { name: SIN_QUESTION }));
    const chip = await sourceChip(SERVICE_CANADA.name);
    expect(chip).toHaveAttribute('href', '/places/service-canada-halifax');

    await user.click(chip);
    expect(
      await screen.findByRole('heading', { level: 1, name: SERVICE_CANADA.name }),
    ).toBeInTheDocument();
  });

  it('shows no source chips under the student’s own question', async () => {
    const user = userEvent.setup();
    await signIn();
    renderApp('/ask');

    await user.type(await screen.findByRole('textbox', { name: 'Your question' }), 'Best pizza?');
    await user.click(sendButton());

    await within(await conversation()).findByText('Best pizza?');
    await waitFor(() => expect(sendButton()).toBeDisabled()); // empty box again
    expect(screen.queryByRole('link', { name: /^Source:/ })).toBeNull();
  });

  it('reopens the previous conversation when the app is closed and opened again', async () => {
    const user = userEvent.setup();
    await signIn();
    const { unmount } = renderApp('/ask');
    await user.click(await screen.findByRole('button', { name: SIN_QUESTION }));
    await sourceChip(SIN_TASK.title);

    unmount();
    renderApp('/ask');

    expect(within(await conversation()).getByText(SIN_QUESTION)).toBeInTheDocument();
    expect(await sourceChip(SIN_TASK.title)).toBeInTheDocument();
  });

  it('disables the box and Send and shows a loading indicator while the answer loads', async () => {
    const user = userEvent.setup();
    await signIn();
    renderApp('/ask');
    const release = holdNextAnswer();

    await user.click(await screen.findByRole('button', { name: SIN_QUESTION }));

    expect(await screen.findByText('Finding an answer…')).toBeInTheDocument();
    expect(questionBox()).toBeDisabled();
    expect(sendButton()).toBeDisabled();

    release();
    await sourceChip(SIN_TASK.title);
    expect(screen.queryByText('Finding an answer…')).toBeNull();
    expect(questionBox()).toBeEnabled();
  });

  it('shows "Something went wrong" with Retry, and Retry resends the same question once', async () => {
    const user = userEvent.setup();
    await signIn();
    renderApp('/ask');
    const ask = vi
      .spyOn(assistantApi, 'askQuestion')
      .mockRejectedValueOnce(new TypeError('Failed to fetch'));

    await user.click(await screen.findByRole('button', { name: SIN_QUESTION }));
    expect(await screen.findByText('Something went wrong')).toBeInTheDocument();
    expect(questionBox()).toBeEnabled();

    await user.click(screen.getByRole('button', { name: 'Retry' }));

    expect(await sourceChip(SIN_TASK.title)).toBeInTheDocument();
    expect(ask).toHaveBeenLastCalledWith(SIN_QUESTION);
    expect(within(await conversation()).getAllByText(SIN_QUESTION)).toHaveLength(1);
    expect(screen.queryByText('Something went wrong')).toBeNull();
  });

  it('shows the daily-limit message without Retry when the limit is reached', async () => {
    const user = userEvent.setup();
    await signIn();
    renderApp('/ask');
    vi.spyOn(assistantApi, 'askQuestion').mockRejectedValueOnce(
      new ApiError(429, 'Daily limit reached', 3600),
    );

    await user.click(await screen.findByRole('button', { name: SIN_QUESTION }));

    const message = await screen.findByRole('alert');
    expect(message).toHaveTextContent(
      'You’ve reached today’s limit — try the checklist or come back tomorrow.',
    );
    expect(within(message).getByRole('link', { name: 'checklist' })).toHaveAttribute(
      'href',
      '/checklist',
    );
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });

  it('opens the checklist from the daily-limit message', async () => {
    const user = userEvent.setup();
    await signInOnboarded();
    renderApp('/ask');
    vi.spyOn(assistantApi, 'askQuestion').mockRejectedValueOnce(
      new ApiError(429, 'Daily limit reached', 3600),
    );
    await user.click(await screen.findByRole('button', { name: SIN_QUESTION }));

    await user.click(
      within(await screen.findByRole('alert')).getByRole('link', { name: 'checklist' }),
    );

    expect(
      await screen.findByRole('heading', { level: 1, name: 'My checklist' }),
    ).toBeInTheDocument();
  });

  it('shows why a question was refused, without Retry and without repeating the SIN', async () => {
    const user = userEvent.setup();
    await signIn();
    renderApp('/ask');

    await user.type(
      await screen.findByRole('textbox', { name: 'Your question' }),
      'My SIN is 123 456 789',
    );
    await user.click(sendButton());

    expect(await screen.findByText(/don’t share your SIN/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
    expect(screen.queryByText('My SIN is 123 456 789')).toBeNull();
    expect(questionBox()).toBeEnabled();
  });

  it('starts a new conversation: clears the screen and shows the starters again', async () => {
    const user = userEvent.setup();
    await signIn();
    const { unmount } = renderApp('/ask');
    await user.click(await screen.findByRole('button', { name: SIN_QUESTION }));
    await sourceChip(SIN_TASK.title);

    await user.click(newConversationButton());

    expect(await screen.findByRole('button', { name: STARTERS[1] })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /^Source:/ })).toBeNull();

    // The new, empty conversation is the one that reopens next time.
    unmount();
    renderApp('/ask');
    expect(await screen.findByRole('button', { name: STARTERS[1] })).toBeInTheDocument();
  });

  it('disables New conversation while an answer is loading', async () => {
    const user = userEvent.setup();
    await signIn();
    renderApp('/ask');
    const release = holdNextAnswer();

    await user.click(await screen.findByRole('button', { name: SIN_QUESTION }));
    await screen.findByText('Finding an answer…');
    expect(newConversationButton()).toBeDisabled();

    release();
    await sourceChip(SIN_TASK.title);
    expect(newConversationButton()).toBeEnabled();
  });

  it('offers Retry when the conversation itself fails to load', async () => {
    const user = userEvent.setup();
    await signIn();
    vi.spyOn(assistantApi, 'getConversation').mockRejectedValueOnce(
      new TypeError('Failed to fetch'),
    );
    renderApp('/ask');

    expect(await screen.findByText('We couldn’t load your conversation.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Retry' }));

    expect(await screen.findByRole('button', { name: SIN_QUESTION })).toBeInTheDocument();
  });

  it('opens from the Ask link in the main navigation', async () => {
    const user = userEvent.setup();
    await signIn();
    renderApp('/profile');

    await user.click(await screen.findByRole('link', { name: 'Ask' }));

    expect(await screen.findByRole('button', { name: SIN_QUESTION })).toBeInTheDocument();
  });
});

// #180: the other ways a question can fail, pinned before failedQuestion is split up.
describe('Ask page, other failed questions', () => {
  it('shows the general refusal, without Retry, when a 422 gives no reason', async () => {
    const user = userEvent.setup();
    await signIn();
    renderApp('/ask');
    vi.spyOn(assistantApi, 'askQuestion').mockRejectedValueOnce(new ApiError(422));

    await user.click(await screen.findByRole('button', { name: SIN_QUESTION }));

    expect(
      await screen.findByText('This question can’t be sent. Please change it and try again.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });

  it('offers Retry when the server answers with another error', async () => {
    const user = userEvent.setup();
    await signIn();
    renderApp('/ask');
    vi.spyOn(assistantApi, 'askQuestion').mockRejectedValueOnce(new ApiError(503, 'Service unavailable'));

    await user.click(await screen.findByRole('button', { name: SIN_QUESTION }));

    expect(await screen.findByText('Something went wrong')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });
});
