import { beforeEach, describe, expect, it } from 'vitest';
import { adminLogIn } from '../api/mockAuthApi';
import { listPlaces, setPlaceActive } from './mockPlacesAdminApi';
import { createTask, listTasks, updateTask } from './mockTasksAdminApi';

const TASK = {
  title: 'Visit the clinic',
  short_description: 'Go there',
  category: 'health',
  priority_group: 'do_soon',
};

async function placeNamed(name) {
  return (await listPlaces()).find((place) => place.name === name);
}

describe('mock admin tasks and places (#56, A2)', () => {
  beforeEach(async () => {
    localStorage.clear();
    await adminLogIn({ email: 'admin@dal.ca', password: 'Admin-demo-pass1!', rememberMe: false });
  });

  it('links a task to an active place', async () => {
    const place = await placeNamed('Access Nova Scotia');

    const task = await createTask({ ...TASK, place_id: place.id });

    expect(task.place_id).toBe(place.id);
  });

  it('refuses a place that does not exist', async () => {
    await expect(createTask({ ...TASK, place_id: 9999 })).rejects.toMatchObject({
      status: 422,
      message: 'The place does not exist',
    });
  });

  it('refuses a new link to a turned off place', async () => {
    const place = await placeNamed('Access Nova Scotia');
    await setPlaceActive(place.id, false);

    await expect(createTask({ ...TASK, place_id: place.id })).rejects.toMatchObject({
      status: 422,
      message: 'The place is turned off',
    });
  });

  it('lets a task keep the place it already has after the place is turned off', async () => {
    const place = await placeNamed('Access Nova Scotia');
    const task = await createTask({ ...TASK, place_id: place.id });
    await setPlaceActive(place.id, false);

    const saved = await updateTask(task.id, { ...TASK, title: 'Visit again', place_id: place.id });

    expect(saved.place_id).toBe(place.id);
    expect((await listTasks()).find((item) => item.id === task.id).title).toBe('Visit again');
  });

  it('refuses switching a task onto a turned off place', async () => {
    const [first, second] = await listPlaces();
    const task = await createTask({ ...TASK, place_id: first.id });
    await setPlaceActive(second.id, false);

    await expect(
      updateTask(task.id, { ...TASK, place_id: second.id }),
    ).rejects.toMatchObject({ status: 422, message: 'The place is turned off' });
  });

  it('still lets a task have no place', async () => {
    const task = await createTask({ ...TASK, place_id: null });

    expect(task.place_id).toBeNull();
  });
});
