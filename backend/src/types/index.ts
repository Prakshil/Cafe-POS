import 'express';

export interface AuthUser {
  userId: string;
  role: string;
  email: string;
  branchIds: string[];   // branches this user belongs to
}

export interface ActiveSession {
  id: string;
  openedAt: Date;
  isActive: boolean;
  branchId: string;
  openedById: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
      activeSession?: ActiveSession;
    }
  }
}
