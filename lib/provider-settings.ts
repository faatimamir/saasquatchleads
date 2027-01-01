import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { sql } from '@vercel/postgres';
import { initAuthDb } from '@/lib/auth';

function encryptionKey() {
  const secret = process.env.AUTH_SECRET || process.env.POSTGRES_URL;
  if (!secret) throw new Error('AUTH_SECRET is required to encrypt provider credentials');
  return createHash('sha256').update(secret).digest();
}
function encrypt(value: string) {
  const iv = randomBytes(12); const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return [iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), encrypted.toString('base64url')].join('.');
}
export async function getUserGroqKey(userId: string) {
  await initAuthDb();
  await sql`CREATE TABLE IF NOT EXISTS user_settings (user_id TEXT PRIMARY KEY REFERENCES app_users(id) ON DELETE CASCADE, groq_api_key_enc TEXT, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`;
  const { rows } = await sql`SELECT groq_api_key_enc FROM user_settings WHERE user_id=${userId} LIMIT 1`;
  const value = rows[0]?.groq_api_key_enc as string | undefined;
  if (!value) return null;
  const [iv, tag, data] = value.split('.');
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), Buffer.from(iv, 'base64url'));
  decipher.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([decipher.update(Buffer.from(data, 'base64url')), decipher.final()]).toString('utf8');
}
export async function saveUserGroqKey(userId: string, key: string | null) {
  await initAuthDb();
  await sql`CREATE TABLE IF NOT EXISTS user_settings (user_id TEXT PRIMARY KEY REFERENCES app_users(id) ON DELETE CASCADE, groq_api_key_enc TEXT, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`;
  if (!key) {
    await sql`DELETE FROM user_settings WHERE user_id=${userId}`;
    return;
  }
  await sql`INSERT INTO user_settings(user_id,groq_api_key_enc,updated_at) VALUES(${userId},${encrypt(key)},NOW()) ON CONFLICT(user_id) DO UPDATE SET groq_api_key_enc=EXCLUDED.groq_api_key_enc, updated_at=NOW()`;
}
