import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { onboardingApi } from '../../api';
import { logIn, SEEDED_EMAIL, SEEDED_PASSWORD } from '../../api/mockAuthApi';
import { getOnboarding, saveOnboardingAnswers } from '../../api/mockOnboardingApi';
import { renderApp } from '../../test/renderApp';
import { formatDisplayDate, parseIsoDate, todayInHalifax, toIsoDate } from '../../utils/dates';

const QUESTIONS = {
  school: 'Which school are you starting at?',
  program: 'What will you study?',
  arrival: 'When do you arrive in Halifax?',
  country: 'What is your home country?',
  international: 'Are you an international student?',
};

const question = (name) => screen.findByRole('heading', { name });
const nextButton = () => screen.getByRole('button', { name: 'Next' });
const backButton = () => screen.getByRole('button', { name: 'Back' });

function daysFromToday(days) {
  const { year, month, day } = parseIsoDate(todayInHalifax());
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return toIsoDate(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
}

async function startOnboarding(path = '/onboarding') {
  await logIn({ email: SEEDED_EMAIL, password: SEEDED_PASSWORD, rememberMe: false });
  renderApp(path);
}

describe('Onboarding', () => {
  it('starts on question 1 with Back and Next disabled until a school is picked', async () => {
    const user = userEvent.setup();
    await startOnboarding();

    expect(await question(QUESTIONS.school)).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Question 1 of 5' })).toHaveAttribute(
      'aria-valuenow',
      '1',
    );
    const radios = screen.getAllByRole('radio');
    expect(radios.map((radio) => radio.closest('label').textContent)).toEqual([
      'Dalhousie University',
      "Saint Mary's University",
      'Mount Saint Vincent University',
      'NSCC',
      'Other',
    ]);
    expect(backButton()).toBeDisabled();
    expect(nextButton()).toBeDisabled();

    await user.click(screen.getByRole('radio', { name: 'Dalhousie University' }));
    expect(nextButton()).toBeEnabled();
  });

  it('uses the focused web layout: header with Emergency, no bottom navigation', async () => {
    await startOnboarding();

    await question(QUESTIONS.school);
    expect(screen.getByRole('link', { name: 'Emergency contacts' })).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Main' })).toBeNull();
  });

  it('goes through all five questions and ends on the checklist', async () => {
    const user = userEvent.setup();
    const arrival = daysFromToday(30);
    await startOnboarding();

    await user.click(await screen.findByRole('radio', { name: "Saint Mary's University" }));
    await user.click(nextButton());

    expect(await question(QUESTIONS.program)).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '2');
    await user.type(screen.getByLabelText('Program'), 'Bachelor of Commerce');
    await user.click(nextButton());

    expect(await question(QUESTIONS.arrival)).toBeInTheDocument();
    expect(nextButton()).toBeDisabled();
    await user.type(screen.getByLabelText('Arrival date'), formatDisplayDate(arrival));
    await user.click(nextButton());

    expect(await question(QUESTIONS.country)).toBeInTheDocument();
    expect(nextButton()).toBeDisabled();
    await user.type(screen.getByRole('combobox', { name: 'Home country' }), 'Ni');
    await user.click(screen.getByRole('option', { name: 'Nigeria' }));
    await user.click(nextButton());

    expect(await question(QUESTIONS.international)).toBeInTheDocument();
    expect(screen.getByText("You're international if you're studying in Canada on a study permit."))
      .toBeInTheDocument();
    const finish = screen.getByRole('button', { name: 'See my checklist' });
    expect(finish).toBeDisabled();
    await user.click(screen.getByRole('radio', { name: 'Yes' }));
    await user.click(finish);

    expect(await screen.findByRole('heading', { name: 'My checklist' })).toBeInTheDocument();
    expect(await getOnboarding()).toEqual({
      answers: {
        school_id: 'SMU',
        program: 'Bachelor of Commerce',
        arrival_date: arrival,
        home_country: 'NG',
        is_international: true,
      },
      current_step: 'international',
      completed: true,
    });
  });

  it('lets the program be skipped, dropping anything typed', async () => {
    const user = userEvent.setup();
    await startOnboarding();

    await user.click(await screen.findByRole('radio', { name: 'NSCC' }));
    await user.click(nextButton());
    await question(QUESTIONS.program);
    expect(nextButton()).toBeEnabled();
    await user.type(screen.getByLabelText('Program'), 'Half typed');
    await user.click(screen.getByRole('button', { name: 'Skip' }));

    expect(await question(QUESTIONS.arrival)).toBeInTheDocument();
    expect((await getOnboarding()).answers.program).toBe('');
    await user.click(backButton());
    expect(await screen.findByLabelText('Program')).toHaveValue('');
  });

  it('keeps answers when going Back and Next, including ones not saved yet', async () => {
    const user = userEvent.setup();
    await startOnboarding();

    await user.click(await screen.findByRole('radio', { name: 'Other' }));
    await user.click(nextButton());
    await question(QUESTIONS.program);
    await user.type(screen.getByLabelText('Program'), 'Nursing');
    await user.click(backButton());

    expect(await question(QUESTIONS.school)).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Other' })).toBeChecked();
    await user.click(nextButton());
    expect(await screen.findByLabelText('Program')).toHaveValue('Nursing');
  });

  it('accepts a future arrival date and explains dates more than a year away', async () => {
    const user = userEvent.setup();
    await startOnboarding();
    await user.click(await screen.findByRole('radio', { name: 'Dalhousie University' }));
    await user.click(nextButton());
    await user.click(await screen.findByRole('button', { name: 'Skip' }));
    await question(QUESTIONS.arrival);
    const input = screen.getByLabelText('Arrival date');

    await user.type(input, formatDisplayDate(daysFromToday(400)));
    expect(screen.getByText(/That date is more than a year away/)).toBeInTheDocument();
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(nextButton()).toBeDisabled();

    await user.clear(input);
    await user.type(input, '31/02/2026');
    expect(screen.getByText('Enter a date like 24/08/2026.')).toBeInTheDocument();

    await user.clear(input);
    await user.type(input, formatDisplayDate(daysFromToday(200)));
    expect(screen.queryByText(/Enter a date|more than a year/)).toBeNull();
    expect(nextButton()).toBeEnabled();
  });

  it('picks the arrival date from the calendar', async () => {
    const user = userEvent.setup();
    await startOnboarding();
    await user.click(await screen.findByRole('radio', { name: 'Dalhousie University' }));
    await user.click(nextButton());
    await user.click(await screen.findByRole('button', { name: 'Skip' }));
    await question(QUESTIONS.arrival);

    await user.click(screen.getByRole('button', { name: 'Open calendar' }));
    await user.click(screen.getByRole('button', { current: 'date' }));

    expect(screen.getByLabelText('Arrival date')).toHaveValue(formatDisplayDate(todayInHalifax()));
    expect(screen.queryByRole('group', { name: 'Choose a date' })).toBeNull();
    expect(nextButton()).toBeEnabled();
  });

  it('resumes on the next unanswered question with earlier answers kept', async () => {
    const user = userEvent.setup();
    await startOnboarding();
    await user.click(await screen.findByRole('radio', { name: 'Mount Saint Vincent University' }));
    await user.click(nextButton());
    await user.type(await screen.findByLabelText('Program'), 'Education');
    await user.click(nextButton());
    await question(QUESTIONS.arrival);
    cleanup();

    // Closed midway; logging in again opens onboarding where they left off.
    renderApp('/onboarding');

    expect(await question(QUESTIONS.arrival)).toBeInTheDocument();
    await user.click(backButton());
    expect(await screen.findByLabelText('Program')).toHaveValue('Education');
    await user.click(backButton());
    expect(await screen.findByRole('radio', { name: 'Mount Saint Vincent University' })).toBeChecked();
  });

  it('does not let a later question be opened by URL before earlier ones are answered', async () => {
    await startOnboarding('/onboarding/country');

    expect(await question(QUESTIONS.school)).toBeInTheDocument();
  });

  it('shows an error and stays put when saving fails', async () => {
    const user = userEvent.setup();
    vi.spyOn(onboardingApi, 'saveOnboardingAnswers').mockRejectedValueOnce(new Error('offline'));
    await startOnboarding();

    await user.click(await screen.findByRole('radio', { name: 'Dalhousie University' }));
    await user.click(nextButton());

    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong. Please try again.');
    expect(screen.getByRole('heading', { name: QUESTIONS.school })).toBeInTheDocument();
  });

  it('opens on question 1 with answers filled in when redone from Profile', async () => {
    const user = userEvent.setup();
    await logIn({ email: SEEDED_EMAIL, password: SEEDED_PASSWORD, rememberMe: false });
    await saveOnboardingAnswers(
      { school_id: 'DAL', arrival_date: daysFromToday(5), home_country: 'CA', is_international: false },
      'international',
    );
    await onboardingApi.completeOnboarding();
    renderApp('/profile');

    await user.click(await screen.findByRole('link', { name: 'Edit my answers' }));
    // #14: Edit my answers opens the answers page, which has Redo onboarding.
    await user.click(await screen.findByRole('link', { name: 'Redo onboarding' }));

    expect(await question(QUESTIONS.school)).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Dalhousie University' })).toBeChecked();
  });
});
