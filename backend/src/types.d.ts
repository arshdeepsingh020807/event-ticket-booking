import type { Role } from '@houseful/shared';

declare global {
  namespace Express {
    interface Request {
      requestId: string;
      user?: { id: number; role: Role; name: string };
    }
  }
}

export {};
