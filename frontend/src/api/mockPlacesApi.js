import { ApiError } from './ApiError';
import { MOCK_PLACES } from './mockPlaces';

// In-browser stand-in for GET /api/v1/places/{id} (see httpPlacesApi.js).
export async function getPlace(id) {
  if (!Object.hasOwn(MOCK_PLACES, id)) throw new ApiError(404, 'Not found');
  return { id, ...MOCK_PLACES[id] };
}
