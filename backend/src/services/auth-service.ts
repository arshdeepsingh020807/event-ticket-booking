import argon2 from 'argon2';
import type { LoginBody, ProfileBody, RegisterBody, User } from '@houseful/shared';
import { isDuplicateKey } from '../db/pool.js';
import type { UserRepository } from '../repositories/user-repository.js';
import { AppError } from '../utils/errors.js';

/** OWASP-recommended argon2id baseline (19 MiB, 2 passes), modest enough for a t4g.small under load. */
const HASH_OPTIONS = { type: argon2.argon2id, memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const;

export const hashPassword = (password: string) => argon2.hash(password, HASH_OPTIONS);

export class AuthService {
  /** Verified against when the email is unknown, so response time does not reveal which emails exist. */
  private readonly dummyHash = hashPassword('not-a-real-password-houseful');

  constructor(private readonly users: UserRepository) {}

  async register(body: RegisterBody): Promise<User> {
    const passwordHash = await hashPassword(body.password);
    try {
      const id = await this.users.create({ name: body.name, email: body.email, passwordHash });
      return (await this.users.findById(id)) as User;
    } catch (err) {
      if (isDuplicateKey(err)) throw new AppError('EMAIL_TAKEN', 'An account with this email already exists');
      throw err;
    }
  }

  async login(body: LoginBody): Promise<User> {
    const found = await this.users.findByEmail(body.email);
    const ok = await argon2.verify(found?.passwordHash ?? (await this.dummyHash), body.password);
    if (!found || !ok) throw new AppError('INVALID_CREDENTIALS', 'Email or password is incorrect');
    const { passwordHash: _hash, ...user } = found;
    return user;
  }

  async me(id: number): Promise<User> {
    const user = await this.users.findById(id);
    if (!user) throw new AppError('UNAUTHENTICATED', 'Please sign in again');
    return user;
  }

  async updateProfile(id: number, body: ProfileBody): Promise<User> {
    await this.users.updateProfile(id, body);
    return this.me(id);
  }
}
