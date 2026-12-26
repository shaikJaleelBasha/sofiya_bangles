import type { NextFunction, Request, Response } from 'express';
import rateLimit from 'express-rate-limit';
import { env } from '../../config/env.js';
import { loggingService } from '../../logging/index.js';

function createAuthRateLimiter(options: {
  windowMs: number;
  max: number;
  code: string;
  message: string;
  description: string;
}) {
  const limiter = rateLimit({
    windowMs: options.windowMs,
    max: options.max,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req, res) => {
      void loggingService.recordSecurityEvent({
        eventType: 'RATE_LIMIT_EXCEEDED',
        severity: 'HIGH',
        description: options.description,
        endpoint: req.originalUrl,
        httpMethod: req.method,
      });
      res.status(429).json({
        success: false,
        data: null,
        error: {
          code: options.code,
          message: options.message,
        },
      });
    },
  });

  // Allow tests to run cleanly unless rate limiting is explicitly tested
  return (req: Request, res: Response, next: NextFunction) => {
    if (env.NODE_ENV === 'test') {
      next();
      return;
    }
    limiter(req, res, next);
  };
}

export const loginRateLimiter = createAuthRateLimiter({
  windowMs: 15 * 60_000,
  max: 20,
  code: 'AUTH_RATE_LIMIT_EXCEEDED',
  message: 'Too many login attempts. Please try again later.',
  description: 'Client exceeded login endpoint rate limit',
});

export const signupRateLimiter = createAuthRateLimiter({
  windowMs: 60 * 60_000,
  max: 15,
  code: 'SIGNUP_RATE_LIMIT_EXCEEDED',
  message: 'Too many signup attempts. Please try again later.',
  description: 'Client exceeded signup endpoint rate limit',
});

export const refreshRateLimiter = createAuthRateLimiter({
  windowMs: 5 * 60_000,
  max: 60,
  code: 'REFRESH_RATE_LIMIT_EXCEEDED',
  message: 'Too many token refresh requests. Please try again later.',
  description: 'Client exceeded refresh endpoint rate limit',
});

export const passwordResetRateLimiter = createAuthRateLimiter({
  windowMs: 15 * 60_000,
  max: 10,
  code: 'PASSWORD_RESET_RATE_LIMIT_EXCEEDED',
  message: 'Too many password reset requests. Please try again later.',
  description: 'Client exceeded password reset endpoint rate limit',
});
