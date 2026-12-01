import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { placesAdminApi, tasksAdminApi } from '../admin-api/index.js';
import { adminLogIn } from '../api/mockAuthApi';
import { renderApp } from '../test/renderApp';

const TITLE = 'Open a bank account';
const place = () => screen.getByLabelText('Place');
const options = () => within(place()).getAllByRole('option').map((o) => o.textContent);

async function openTask() {
  const task = (await tasksAdminApi.listTasks()).find((item) => item.title === TITLE);
  renderApp(`/admin/tasks/${task.id}`);
  await screen.findByRole('heading', { level: 1, name: TITLE });
  return task;
}

async function placeNamed(name) {
  return (await placesAdminApi.listPlaces()).find((item) => item.name === name);
}

async function savedPlaceId(taskId) {
  return (await tasksAdminApi.listTasks()).find((item) => item.id === taskId).place_id;
}

describe('Place picker in the Task editor (#56, A2)', () => {
  beforeEach(async () => {
    localStorage.clear();
    await adminLogIn({ email: 'admin@dal.ca', password: 'Admin-demo-pass1!', rememberMe: false });
  });

  it('offers no place and every active place, by name', async () => {
    await openTask();

    expect(place()).toHaveValue('');
    expect(options()).toEqual(['No place', 'Access Nova Scotia', 'Service Canada Centre']);
  });

  it('links the task to a place, and clears it again', async () => {
    const user = userEvent.setup();
    const task = await openTask();
    const ans = await placeNamed('Access Nova Scotia');

    await user.selectOptions(place(), 'Access Nova Scotia');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByRole('table');
    expect(await savedPlaceId(task.id)).toBe(ans.id);

    cleanup();
    await openTask();
    expect(place()).toHaveValue(String(ans.id));
    await user.selectOptions(place(), 'No place');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByRole('table');

    expect(await savedPlaceId(task.id)).toBeNull();
  });

  it('does not offer a turned off place to a task that has no link to it', async () => {
    const ans = await placeNamed('Access Nova Scotia');
    await placesAdminApi.setPlaceActive(ans.id, false);

    await openTask();

    expect(options()).toEqual(['No place', 'Service Canada Centre']);
  });

  it('keeps showing a turned off place on the task that already uses it', async () => {
    const user = userEvent.setup();
    const task = await openTask();
    const ans = await placeNamed('Access Nova Scotia');
    await user.selectOptions(place(), 'Access Nova Scotia');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByRole('table');
    await placesAdminApi.setPlaceActive(ans.id, false);

    cleanup();
    await openTask();
    expect(options()).toContain('Access Nova Scotia (turned off)');
    expect(place()).toHaveValue(String(ans.id));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByRole('table');

    expect(await savedPlaceId(task.id)).toBe(ans.id);
  });
});
