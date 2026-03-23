/**
 * Thrown when the server returns an HTTP 4xx response.
 * Body is parsed as RFC 7807 Problem Details.
 */
export class ApiError extends Error {
  readonly status: number;
  readonly type: string;
  readonly title: string;
  readonly detail: string;

  constructor(status: number, type: string, title: string, detail: string) {
    super(`ApiError ${status}: ${title} — ${detail}`);
    this.name = 'ApiError';
    this.status = status;
    this.type = type;
    this.title = title;
    this.detail = detail;
  }
}

/**
 * Thrown when the server returns an HTTP 5xx response.
 */
export class ServerError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(`ServerError ${status}: ${message}`);
    this.name = 'ServerError';
    this.status = status;
  }
}

/**
 * Thrown when the HTTP request could not be sent at all (DNS failure,
 * connection refused, timeout, etc.). Always retryable.
 */
export class NetworkError extends Error {
  readonly cause: Error;
  readonly retryable = true as const;

  constructor(cause: Error) {
    super(`NetworkError: ${cause.message}`);
    this.name = 'NetworkError';
    this.cause = cause;
  }
}
