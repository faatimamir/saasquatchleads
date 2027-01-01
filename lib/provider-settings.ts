import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { sql } from '@vercel/postgres';
import { initAuthDb } from '@/lib/auth';

export type ProviderId = 'openai' | 'anthropic' | 'gemini' | 'groq' | 'openrouter' | 'deepseek' | 'mistral' | 'together' | 'xai' | 'custom';
export type ProviderProfile = { provider: ProviderId; model: string; baseUrl?: string; apiKey: string };
export type PublicProviderProfile = { provider: ProviderId; model: string; baseUrl?: string; hasKey: boolean; updatedAt: string };

export const PROVIDERS: Record<ProviderId, { name: string; defaultModel: string; baseUrl?: string; kind: 'openai' | 'anthropic' | 'gemini' }> = {
  openai: { name: 'OpenAI', defaultModel: 'gpt-4o-mini', baseUrl: 'https://api.openai.com/v1', kind: 'openai' },
  anthropic: { name: 'Anthropic', defaultModel: 'claude-3-5-haiku-latest', kind: 'anthropic' },
  gemini: { name: 'Google Gemini', defaultModel: 'gemini-2.0-flash', kind: 'gemini' },
  groq: { name: 'Groq', defaultModel: 'llama-3.3-70b-versatile', baseUrl: 'https://api.groq.com/openai/v1', kind: 'openai' },
  openrouter: { name: 'OpenRouter', defaultModel: 'openai/gpt-4o-mini', baseUrl: 'https://openrouter.ai/api/v1', kind: 'openai' },
  deepseek: { name: 'DeepSeek', defaultModel: 'deepseek-chat', baseUrl: 'https://api.deepseek.com/v1', kind: 'openai' },
  mistral: { name: 'Mistral', defaultModel: 'mistral-small-latest', baseUrl: 'https://api.mistral.ai/v1', kind: 'openai' },
  together: { name: 'Together AI', defaultModel: 'meta-llama/Llama-3.3-70B-Instruct-Turbo', baseUrl: 'https://api.together.xyz/v1', kind: 'openai' },
  xai: { name: 'xAI', defaultModel: 'grok-2-latest', baseUrl: 'https://api.x.ai/v1', kind: 'openai' },
  custom: { name: 'Custom OpenAI-compatible', defaultModel: '', kind: 'openai' },
};
function encryptionKey() {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error('AUTH_SECRET is required to encrypt provider credentials');
  return createHash('sha256').update(secret).digest();
}
function encrypt(value: string) {
  const iv = randomBytes(12); const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return [iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), encrypted.toString('base64url')].join('.');
}
function decrypt(value: string) {
  const [iv, tag, data] = value.split('.');
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), Buffer.from(iv, 'base64url'));
  decipher.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([decipher.update(Buffer.from(data, 'base64url')), decipher.final()]).toString('utf8');
}
let providerDbReady: Promise<void> | null = null;
async function ensureProviderDb() {
  if (!providerDbReady) providerDbReady = (async () => {
    await initAuthDb();
    await sql`CREATE TABLE IF NOT EXISTS user_settings (user_id TEXT PRIMARY KEY REFERENCES app_users(id) ON DELETE CASCADE, groq_api_key_enc TEXT, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`;
    await sql`CREATE TABLE IF NOT EXISTS user_provider_profiles (
      user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE, provider TEXT NOT NULL,
      api_key_enc TEXT NOT NULL, model TEXT NOT NULL, base_url TEXT, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (user_id, provider)
    )`;
    await sql`ALTER TABLE user_settings ADD COLUMN IF NOT EXISTS active_provider TEXT`;
  })().catch(error => { providerDbReady = null; throw error; });
  await providerDbReady;
}
export async function getUserGroqKey(userId: string) {
  await ensureProviderDb();
  const { rows } = await sql`SELECT groq_api_key_enc FROM user_settings WHERE user_id=${userId} LIMIT 1`;
  const value = rows[0]?.groq_api_key_enc as string | undefined;
  return value ? decrypt(value) : null;
}
export async function saveUserGroqKey(userId: string, key: string | null) {
  await ensureProviderDb();
  await sql`INSERT INTO user_settings(user_id,groq_api_key_enc,updated_at) VALUES(${userId},${key ? encrypt(key) : null},NOW())
    ON CONFLICT(user_id) DO UPDATE SET groq_api_key_enc=EXCLUDED.groq_api_key_enc,updated_at=NOW()`;
}
export async function listProviderProfiles(userId: string): Promise<PublicProviderProfile[]> {
  await ensureProviderDb();
  const { rows } = await sql`SELECT provider,model,base_url,updated_at FROM user_provider_profiles WHERE user_id=${userId} ORDER BY updated_at DESC`;
  const profiles = rows.map((r: any) => ({ provider: r.provider as ProviderId, model: String(r.model), baseUrl: r.base_url || undefined, hasKey: true, updatedAt: new Date(r.updated_at).toISOString() }));
  if (!profiles.some(p => p.provider === 'groq') && await getUserGroqKey(userId)) profiles.push({ provider: 'groq', model: PROVIDERS.groq.defaultModel, baseUrl: PROVIDERS.groq.baseUrl, hasKey: true, updatedAt: new Date().toISOString() });
  return profiles;
}
export async function getActiveProviderId(userId: string): Promise<ProviderId | null> {
  await ensureProviderDb();
  const { rows } = await sql`SELECT active_provider FROM user_settings WHERE user_id=${userId} LIMIT 1`;
  const value = rows[0]?.active_provider;
  return value && value in PROVIDERS ? value as ProviderId : null;
}
export async function setActiveProvider(userId: string, provider: ProviderId) {
  await ensureProviderDb();
  await sql`INSERT INTO user_settings(user_id,active_provider,updated_at) VALUES(${userId},${provider},NOW())
    ON CONFLICT(user_id) DO UPDATE SET active_provider=EXCLUDED.active_provider,updated_at=NOW()`;
}
export async function saveProviderProfile(userId: string, input: ProviderProfile) {
  await ensureProviderDb();
  const old = await getProviderProfile(userId, input.provider);
  const key = input.apiKey.trim() || old?.apiKey;
  if (!key) throw new Error('Enter an API key for this provider');
  await sql`INSERT INTO user_provider_profiles(user_id,provider,api_key_enc,model,base_url,updated_at)
    VALUES(${userId},${input.provider},${encrypt(key)},${input.model},${input.baseUrl || null},NOW())
    ON CONFLICT(user_id,provider) DO UPDATE SET api_key_enc=EXCLUDED.api_key_enc,model=EXCLUDED.model,base_url=EXCLUDED.base_url,updated_at=NOW()`;
  if (!(await getActiveProviderId(userId))) await setActiveProvider(userId, input.provider);
}
export async function getProviderProfile(userId: string, provider: ProviderId): Promise<ProviderProfile | null> {
  await ensureProviderDb();
  const { rows } = await sql`SELECT api_key_enc,model,base_url FROM user_provider_profiles WHERE user_id=${userId} AND provider=${provider} LIMIT 1`;
  const r = rows[0];
  if (r) return { provider, apiKey: decrypt(String(r.api_key_enc)), model: String(r.model), baseUrl: r.base_url || undefined };
  if (provider === 'groq') {
    const legacy = await getUserGroqKey(userId);
    if (legacy) return { provider, apiKey: legacy, model: PROVIDERS.groq.defaultModel, baseUrl: PROVIDERS.groq.baseUrl };
  }
  return null;
}
export async function removeProviderProfile(userId: string, provider: ProviderId) {
  await ensureProviderDb();
  await sql`DELETE FROM user_provider_profiles WHERE user_id=${userId} AND provider=${provider}`;
  if (provider === 'groq') await saveUserGroqKey(userId, null);
  if (await getActiveProviderId(userId) === provider) {
    const { rows } = await sql`SELECT provider FROM user_provider_profiles WHERE user_id=${userId} ORDER BY updated_at DESC LIMIT 1`;
    if (rows[0]?.provider) await setActiveProvider(userId, rows[0].provider as ProviderId);
    else await sql`UPDATE user_settings SET active_provider=NULL WHERE user_id=${userId}`;
  }
}
export async function resolveProvider(userId?: string | null): Promise<ProviderProfile> {
  if (userId) {
    const active = await getActiveProviderId(userId);
    if (active) {
      const profile = await getProviderProfile(userId, active);
      if (profile) return { ...profile, baseUrl: profile.baseUrl || PROVIDERS[active].baseUrl };
    }
    const legacy = await getProviderProfile(userId, 'groq');
    if (legacy) return { ...legacy, baseUrl: PROVIDERS.groq.baseUrl };
  }
  const key = process.env.GROQ_API_KEY;
  if (!key) throw new Error('Connect an AI provider in Workspace settings or configure GROQ_API_KEY on the server');
  return { provider: 'groq', apiKey: key, model: PROVIDERS.groq.defaultModel, baseUrl: PROVIDERS.groq.baseUrl };
}
