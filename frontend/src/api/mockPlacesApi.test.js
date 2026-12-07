import { describe, expect, it } from 'vitest';
import { getPlace } from './mockPlacesApi';
import { MOCK_PLACES } from './mockPlaces';

describe('mock places API (#57)', () => {
  it('returns the place with its id', async () => {
    expect(await getPlace('access-nova-scotia')).toEqual({
      id: 'access-nova-scotia',
      ...MOCK_PLACES['access-nova-scotia'],
    });
  });

  it('refuses an unknown id with 404', async () => {
    await expect(getPlace('nowhere')).rejects.toMatchObject({ status: 404 });
  });
});
