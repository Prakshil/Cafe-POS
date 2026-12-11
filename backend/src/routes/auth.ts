import { Router, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import prisma from '../lib/prisma.js';
import { signAccess, signRefresh, verifyRefreshToken, verifyInviteToken } from '../lib/jwt.js';
import { authenticate } from '../middleware/authenticate.js';
import { REFRESH_COOKIE_NAME, REFRESH_COOKIE_OPTIONS } from '../lib/constants.js';
import { rateLimit } from '../middleware/rateLimit.js';
import { asyncHandler, AppError, unauthorized, badRequest, forbidden, notFound } from '../lib/errors.js';
import '../types/index.js';

const router = Router();

const MIN_PASSWORD_LENGTH = 8;

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  keyPrefix: 'auth:login',
  message: 'Too many login attempts. Please wait a few minutes and try again.',
  key: (req) => (typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : undefined),
});

const setPasswordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 15,
  keyPrefix: 'auth:set-password',
  message: 'Too many attempts. Please try again later.',
});

/** Shape returned to the client on login/refresh — includes branch access. */
function toAuthUser(user: {
  id: string;
  email: string;
  name: string | null;
  role: string;
  status: string;
  branches: { id: string; name: string }[];
}) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    status: user.status,
    branches: user.branches,
  };
}

// POST /api/auth/login
router.post(
  '/login',
  loginLimiter,
  asyncHandler(async (req: Request, res: Response) => {
    const { email, password } = req.body ?? {};
    const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    const normalizedPassword = typeof password === 'string' ? password : '';

    if (!normalizedEmail || !normalizedPassword) {
      throw badRequest('Email and password are required', 'CREDENTIALS_REQUIRED');
    }

    const user = await prisma.user.findFirst({
      where: { email: { equals: normalizedEmail, mode: 'insensitive' } },
      include: { branches: { select: { id: true, name: true } } },
    });

    if (!user) {
      const totalUsers = await prisma.user.count();
      if (totalUsers === 0) {
        throw new AppError(
          401,
          'No users are set up yet. Run `npm run db:seed-users` in backend, then log in with admin@cafepos.local / Admin@123.',
          'NO_USERS_SEEDED',
        );
      }
      throw unauthorized('Invalid email or password', 'INVALID_CREDENTIALS');
    }

    if (!user.password) {
      throw forbidden(
        'Password not set for this account. Use the invite link to set your password.',
        'PASSWORD_NOT_SET',
      );
    }

    if (user.status === 'DISABLED') {
      throw forbidden('Account is disabled', 'ACCOUNT_DISABLED');
    }

    if (!user.emailVerified) {
      throw forbidden('Please verify your email first', 'EMAIL_NOT_VERIFIED');
    }

    const validPassword = await bcrypt.compare(normalizedPassword, user.password);
    if (!validPassword) {
      throw unauthorized('Invalid email or password', 'INVALID_CREDENTIALS');
    }

    const tokenPayload = { userId: user.id, role: user.role, email: user.email };
    const accessToken = signAccess(tokenPayload);
    const refreshToken = signRefresh(tokenPayload);

    res.cookie(REFRESH_COOKIE_NAME, refreshToken, REFRESH_COOKIE_OPTIONS);

    res.json({
      accessToken,
      user: toAuthUser(user),
    });
  }),
);

// POST /api/auth/logout
router.post('/logout', (_req: Request, res: Response) => {
  res.clearCookie(REFRESH_COOKIE_NAME, { path: '/api/auth' });
  res.json({ message: 'Logged out successfully' });
});

// POST /api/auth/refresh
router.post(
  '/refresh',
  asyncHandler(async (req: Request, res: Response) => {
    const refreshToken = req.cookies?.[REFRESH_COOKIE_NAME];

    if (!refreshToken) {
      throw unauthorized('No refresh token', 'NO_REFRESH_TOKEN');
    }

    let payload;
    try {
      payload = verifyRefreshToken(refreshToken);
    } catch {
      res.clearCookie(REFRESH_COOKIE_NAME, { path: '/api/auth' });
      throw unauthorized('Invalid refresh token', 'INVALID_REFRESH_TOKEN');
    }

    const user = await prisma.user.findUnique({
      where: { id: payload.userId },
      include: { branches: { select: { id: true, name: true } } },
    });

    if (!user || user.status === 'DISABLED') {
      res.clearCookie(REFRESH_COOKIE_NAME, { path: '/api/auth' });
      throw unauthorized('User not found or disabled', 'INVALID_REFRESH_TOKEN');
    }

    const tokenPayload = { userId: user.id, role: user.role, email: user.email };
    const newAccessToken = signAccess(tokenPayload);
    const newRefreshToken = signRefresh(tokenPayload);

    res.cookie(REFRESH_COOKIE_NAME, newRefreshToken, REFRESH_COOKIE_OPTIONS);

    res.json({
      accessToken: newAccessToken,
      user: toAuthUser(user),
    });
  }),
);

// POST /api/auth/set-password
router.post(
  '/set-password',
  setPasswordLimiter,
  asyncHandler(async (req: Request, res: Response) => {
    const { token, password, confirmPassword } = req.body ?? {};

    if (!token || !password || !confirmPassword) {
      throw badRequest('All fields are required', 'FIELDS_REQUIRED');
    }

    if (typeof password !== 'string' || typeof confirmPassword !== 'string') {
      throw badRequest('Password fields must be text', 'VALIDATION_ERROR');
    }

    if (password !== confirmPassword) {
      throw badRequest('Passwords do not match', 'PASSWORD_MISMATCH');
    }

    if (password.length < MIN_PASSWORD_LENGTH) {
      throw badRequest(
        `Password must be at least ${MIN_PASSWORD_LENGTH} characters`,
        'PASSWORD_TOO_SHORT',
      );
    }

    let decoded;
    try {
      decoded = verifyInviteToken(token);
    } catch (error) {
      if ((error as Error).name === 'TokenExpiredError') {
        throw badRequest('Invite link has expired. Please request a new one.', 'TOKEN_EXPIRED');
      }
      throw badRequest('Invalid or expired token', 'INVALID_TOKEN');
    }

    const user = await prisma.user.findUnique({ where: { email: decoded.email } });
    if (!user) {
      throw notFound('User not found', 'USER_NOT_FOUND');
    }

    // Reject replayed/rotated invite links.
    if (!user.verifyToken || user.verifyToken !== token) {
      throw badRequest('Invalid or expired token', 'INVALID_TOKEN');
    }

    const hashedPassword = await bcrypt.hash(password, 12);

    await prisma.user.update({
      where: { email: decoded.email },
      data: {
        password: hashedPassword,
        emailVerified: true,
        status: 'ACTIVE',
        verifyToken: null,
      },
    });

    res.json({ message: 'Password set successfully. You can now log in.' });
  }),
);

// GET /api/auth/verify-email
router.get(
  '/verify-email',
  asyncHandler(async (req: Request, res: Response) => {
    const { token } = req.query;

    if (!token || typeof token !== 'string') {
      throw badRequest('Token is required', 'TOKEN_REQUIRED');
    }

    let decoded;
    try {
      decoded = verifyInviteToken(token);
    } catch {
      throw badRequest('Invalid or expired token', 'INVALID_TOKEN');
    }

    const user = await prisma.user.findUnique({ where: { email: decoded.email } });
    if (!user) {
      throw notFound('User not found', 'USER_NOT_FOUND');
    }

    // Only the token currently on the account may verify the email.
    if (!user.verifyToken || user.verifyToken !== token) {
      throw badRequest('Invalid or expired token', 'INVALID_TOKEN');
    }

    await prisma.user.update({
      where: { email: decoded.email },
      data: {
        emailVerified: true,
        status: user.status === 'DISABLED' ? 'DISABLED' : 'ACTIVE',
        verifyToken: null,
      },
    });

    res.json({ message: 'Email verified successfully' });
  }),
);

// GET /api/auth/me
router.get(
  '/me',
  authenticate,
  asyncHandler(async (req: Request, res: Response) => {
    const user = await prisma.user.findUnique({
      where: { id: req.user!.userId },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        status: true,
        createdAt: true,
        branches: { select: { id: true, name: true } },
      },
    });

    if (!user) {
      throw notFound('User not found', 'USER_NOT_FOUND');
    }

    res.json(user);
  }),
);

export default router;
