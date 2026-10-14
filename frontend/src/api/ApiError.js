export class ApiError extends Error {
  /**
   * @param {number} status HTTP status code
   * @param {string} [message]
   * @param {number} [retryAfter] seconds until the request may be retried (429 responses)
   */
  constructor(status, message = 'Request failed', retryAfter = 0) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.retryAfter = retryAfter;
  }
}
