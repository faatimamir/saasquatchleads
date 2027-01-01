import { createHmac, randomBytes, scryptSync, timingSafeEqual, randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { sql } from '@vercel/postgres';
import { initDb } from '@/lib/db';

const COOKIE = 'sasl_session';
const SESSION_SECONDS = 60 * 60 * 24 * 7;

export type SessionUser = { id: string; name: string; email: string };

function secret() {
  const value = process.env.AUTH_SECRET;
  if (!value) throw new Error('AUTH_SECRET is required for account authentication');
  return value;
}

let authDbReady: Promise<void> | null = null;

export async function initAuthDb() {
  if (!authDbReady) authDbReady = (async () => {
  await initDb();
  await sql`
    CREATE TABLE IF NOT EXISTS app_users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;
  await sql`CREATE UNIQUE INDEX IF NOT EXISTS app_users_email_lower_idx ON app_users (LOWER(email))`;
  await sql`ALTER TABLE saved_leads ADD COLUMN IF NOT EXISTS user_id TEXT`;
  await sql`ALTER TABLE saved_leads DROP CONSTRAINT IF EXISTS saved_leads_place_id_key`;
  await sql`CREATE UNIQUE INDEX IF NOT EXISTS saved_leads_user_place_idx ON saved_leads (user_id, place_id)`;
  })().catch((error) => { authDbReady = null; throw error; });
  await authDbReady;
}

function hashPassword(password: string, salt = randomBytes(16).toString('hex')) {
  const derived = scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, stored: string) {
  const [salt, expected] = stored.split(':');
  if (!salt || !expected) return false;
  const actual = scryptSync(password, salt, 64);
  const expectedBuffer = Buffer.from(expected, 'hex');
  return actual.length === expectedBuffer.length && timingSafeEqual(actual, expectedBuffer);
}

function sign(payload: string) {
  return createHmac('sha256', secret()).update(payload).digest('base64url');
}

function makeToken(userId: string) {
  const payload = Buffer.from(JSON.stringify({ sub: userId, exp: Math.floor(Date.now() / 1000) + SESSION_SECONDS })).toString('base64url');
  return `${payload}.${sign(payload)}`;
}

function readToken(token: string): string | null {
  const [payload, signature] = token.split('.');
  if (!payload || !signature) return null;
  const expected = sign(payload);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return data.sub && data.exp > Math.floor(Date.now() / 1000) ? String(data.sub) : null;
  } catch { return null; }
}

export async function getSessionUser(req: NextRequest): Promise<SessionUser | null> {
  const token = req.cookies.get(COOKIE)?.value;
  if (!token) return null;
  const userId = readToken(token);
  if (!userId) return null;
  await initAuthDb();
  const { rows } = await sql`SELECT id, name, email FROM app_users WHERE id = ${userId} LIMIT 1`;
  return (rows[0] as SessionUser) || null;
}

export async function requireSession(req: NextRequest) {
  const user = await getSessionUser(req);
  if (!user) return { user: null, response: NextResponse.json({ error: 'Please sign in to continue', code: 'UNAUTHENTICATED' }, { status: 401 }) };
  return { user, response: null };
}

export async function registerUser(name: string, email: string, password: string) {
  secret();
  await initAuthDb();
  const normalizedEmail = email.trim().toLowerCase();
  const existing = await sql`SELECT id FROM app_users WHERE LOWER(email) = ${normalizedEmail} LIMIT 1`;
  if (existing.rows.length) throw new Error('An account with this email already exists');
  const id = randomUUID();
  await sql`INSERT INTO app_users (id, name, email, password_hash) VALUES (${id}, ${name.trim()}, ${normalizedEmail}, ${hashPassword(password)})`;
  // The first account adopts pre-existing, unowned pipeline rows from the single-user version.
  await sql`UPDATE saved_leads SET user_id = ${id} WHERE user_id IS NULL AND NOT EXISTS (SELECT 1 FROM app_users WHERE id <> ${id})`;
  return { id, name: name.trim(), email: normalizedEmail };
}

export async function authenticateUser(email: string, password: string) {
  secret();
  await initAuthDb();
  const normalizedEmail = email.trim().toLowerCase();
  const { rows } = await sql`SELECT id, name, email, password_hash FROM app_users WHERE LOWER(email) = ${normalizedEmail} LIMIT 1`;
  const row = rows[0];
  if (!row || !verifyPassword(password, String(row.password_hash))) return null;
  return { id: String(row.id), name: String(row.name), email: String(row.email) };
}

export function attachSession(response: NextResponse, userId: string) {
  response.cookies.set(COOKIE, makeToken(userId), {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_SECONDS,
  });
  return response;
}

export function clearSession(response: NextResponse) {
  response.cookies.set(COOKIE, '', { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: 0 });
  return response;
}
