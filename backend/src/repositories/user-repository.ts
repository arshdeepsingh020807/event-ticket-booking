import type { ResultSetHeader } from 'mysql2';
import type { ProfileBody, Role, User } from '@houseful/shared';
import type { Db, Row } from '../db/pool.js';

const toUser = (r: Row): User => ({
  id: r.id as number,
  name: r.name as string,
  email: r.email as string,
  phone: r.phone as string | null,
  city: r.city as string | null,
  role: r.role as Role,
  createdAt: (r.created_at as Date).toISOString(),
});

const SELECT =
  'SELECT u.id, u.name, u.email, u.phone, u.city, u.created_at, u.password_hash, r.name AS role FROM users u JOIN roles r ON r.id = u.role_id';

export class UserRepository {
  constructor(private readonly db: Db) {}

  async findByEmail(email: string): Promise<(User & { passwordHash: string }) | null> {
    const [[r]] = await this.db.query<Row[]>(`${SELECT} WHERE u.email = ?`, [email]);
    return r ? { ...toUser(r), passwordHash: r.password_hash as string } : null;
  }

  async findById(id: number): Promise<User | null> {
    const [[r]] = await this.db.query<Row[]>(`${SELECT} WHERE u.id = ?`, [id]);
    return r ? toUser(r) : null;
  }

  async create(u: { name: string; email: string; passwordHash: string; role?: Role }): Promise<number> {
    const [result] = await this.db.query<ResultSetHeader>(
      'INSERT INTO users (name, email, password_hash, role_id) VALUES (?, ?, ?, (SELECT id FROM roles WHERE name = ?))',
      [u.name, u.email, u.passwordHash, u.role ?? 'USER'],
    );
    return result.insertId;
  }

  async updateProfile(id: number, p: ProfileBody) {
    await this.db.query('UPDATE users SET name = ?, phone = ?, city = ? WHERE id = ?', [
      p.name,
      p.phone,
      p.city,
      id,
    ]);
  }
}
