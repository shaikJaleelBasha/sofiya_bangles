import type { Request, Response } from 'express';
import { z } from 'zod';
import { authService } from './auth.service.js';

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
});

const refreshSchema = z.object({
  refresh_token: z.string().min(10),
});

export async function loginController(req: Request, res: Response): Promise<void> {
  const payload = loginSchema.parse(req.body);
  const session = await authService.login(payload);

  res.status(200).json({
    success: true,
    data: {
      access_token: session.accessToken,
      refresh_token: session.refreshToken,
      user: {
        id: session.userId,
        role: session.role,
      },
    },
    meta: null,
    error: null,
  });
}

export async function refreshTokenController(req: Request, res: Response): Promise<void> {
  const payload = refreshSchema.parse(req.body);
  const session = await authService.refreshToken({ refreshToken: payload.refresh_token });

  res.status(200).json({
    success: true,
    data: {
      access_token: session.accessToken,
      refresh_token: session.refreshToken,
      user: {
        id: session.userId,
        role: session.role,
      },
    },
    meta: null,
    error: null,
  });
}

export async function logoutController(req: Request, res: Response): Promise<void> {
  const userId = req.user!.id;
  const role = req.user!.role;
  await authService.logout(userId, role);

  res.status(200).json({
    success: true,
    data: { logged_out: true },
    meta: null,
    error: null,
  });
}

export async function meController(req: Request, res: Response): Promise<void> {
  res.status(200).json({
    success: true,
    data: req.user,
    meta: null,
    error: null,
  });
}
