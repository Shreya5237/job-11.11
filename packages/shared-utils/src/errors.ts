export class AppError extends Error {
  public readonly code: string;
  public readonly statusCode: number;
  public readonly details?: unknown;

  constructor(message: string, code = 'APP_ERROR', statusCode = 500, details?: unknown) {
    super(message);
    this.name = this.constructor.name;
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}

export class ValidationError extends AppError {
  constructor(message: string, details?: unknown) {
    super(message, 'VALIDATION_ERROR', 400, details);
  }
}

export class AuthError extends AppError {
  constructor(message = 'Authentication required') {
    super(message, 'AUTH_ERROR', 401);
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Resource not found') {
    super(message, 'NOT_FOUND', 404);
  }
}

export class DailyLimitReachedError extends AppError {
  public readonly limit: number;
  public readonly nextResetAt: string;

  constructor(limit: number, nextResetAt: string) {
    super(
      `Daily application limit of ${limit} reached. Next reset at ${nextResetAt}.`,
      'DAILY_LIMIT_REACHED',
      429,
      { limit, nextResetAt },
    );
    this.limit = limit;
    this.nextResetAt = nextResetAt;
  }
}

export class DuplicateApplicationError extends AppError {
  constructor(externalJobId: string) {
    super(
      `An application for job ${externalJobId} has already been recorded.`,
      'DUPLICATE_APPLICATION',
      409,
      { externalJobId },
    );
  }
}

export class ExternalServiceError extends AppError {
  constructor(service: string, message: string, details?: unknown) {
    super(`${service} error: ${message}`, 'EXTERNAL_SERVICE_ERROR', 502, details);
  }
}
