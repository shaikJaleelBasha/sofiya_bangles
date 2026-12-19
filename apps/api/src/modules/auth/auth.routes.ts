import { Router } from 'express';
import { requireAuth } from '../../middleware/authMiddleware.js';
import {
  loginController,
  logoutController,
  meController,
  refreshTokenController,
} from './auth.controller.js';

export const authRouter: Router = Router();

authRouter.post('/login', loginController);
authRouter.post('/refresh', refreshTokenController);
authRouter.post('/logout', requireAuth, logoutController);
authRouter.get('/me', requireAuth, meController);
