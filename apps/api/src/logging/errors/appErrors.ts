export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: Record<string, unknown>;
  public readonly moduleContext: string;
  public readonly isOperational: boolean;

  constructor(options: {
    message: string;
    statusCode: number;
    code: string;
    moduleContext?: string;
    details?: Record<string, unknown>;
    isOperational?: boolean;
    cause?: unknown;
  }) {
    super(options.message, options.cause ? { cause: options.cause } : undefined);
    this.name = new.target.name;
    this.statusCode = options.statusCode;
    this.code = options.code;
    this.moduleContext = options.moduleContext ?? 'Application';
    this.details = options.details;
    this.isOperational = options.isOperational ?? true;
    Error.captureStackTrace?.(this, new.target);
  }
}

export class ValidationError extends AppError {
  constructor(message: string, details?: Record<string, unknown>, moduleContext = 'Validation') {
    super({
      message,
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      details,
      moduleContext,
    });
  }
}

export class AuthenticationError extends AppError {
  constructor(message = 'Authentication required', details?: Record<string, unknown>, moduleContext = 'Auth') {
    super({
      message,
      statusCode: 401,
      code: 'UNAUTHORIZED',
      details,
      moduleContext,
    });
  }
}

export class AuthorizationError extends AppError {
  constructor(message = 'Access denied', details?: Record<string, unknown>, moduleContext = 'RBAC') {
    super({
      message,
      statusCode: 403,
      code: 'FORBIDDEN',
      details,
      moduleContext,
    });
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Resource not found', details?: Record<string, unknown>, moduleContext = 'Resource') {
    super({
      message,
      statusCode: 404,
      code: 'NOT_FOUND',
      details,
      moduleContext,
    });
  }
}

export class ConflictError extends AppError {
  constructor(message = 'Resource conflict', code = 'CONFLICT', details?: Record<string, unknown>, moduleContext = 'Domain') {
    super({
      message,
      statusCode: 409,
      code,
      details,
      moduleContext,
    });
  }
}

export class TooManyRequestsError extends AppError {
  constructor(message = 'Too many requests', code = 'TOO_MANY_REQUESTS', details?: Record<string, unknown>, moduleContext = 'Security') {
    super({
      message,
      statusCode: 429,
      code,
      details,
      moduleContext,
    });
  }
}

export class DatabaseError extends AppError {
  constructor(message = 'Database operation failed', cause?: unknown, moduleContext = 'Database') {
    super({
      message,
      statusCode: 503,
      code: 'DATABASE_ERROR',
      moduleContext,
      cause,
    });
  }
}

export class ExternalServiceError extends AppError {
  constructor(message = 'External service unavailable', cause?: unknown, moduleContext = 'ExternalService') {
    super({
      message,
      statusCode: 502,
      code: 'EXTERNAL_SERVICE_ERROR',
      moduleContext,
      cause,
    });
  }
}
