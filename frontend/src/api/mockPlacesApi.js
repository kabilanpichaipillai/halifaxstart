import { ApiError } from './ApiError';
import { MOCK_PLACES } from './mockPlaces';
import { NOT_FOUND } from './statusCodes';

// In-browser stand-in for GET /api/v1/places/{id} (see httpPlacesApi.js).
export async function getPlace(id) {
  if (!Object.hasOwn(MOCK_PLACES, id)) throw new ApiError(NOT_FOUND, 'Not found');
  return { id, ...MOCK_PLACES[id] };
}
