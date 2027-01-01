import { PROVIDERS, ProviderId, ProviderProfile, resolveProvider } from '@/lib/provider-settings';
type CompletionOptions = { maxTokens?: number; temperature?: number };
function endpoint(baseUrl: string) { const clean = baseUrl.replace(/\/+$/, ''); return clean.endsWith('/chat/completions') ? clean : clean + '/chat/completions'; }
function validateCustomUrl(value: string) {
  let url: URL;
  try { url = new URL(value); } catch { throw new Error('Enter a valid provider URL'); }
  const host = url.hostname.toLowerCase();
  if (url.protocol !== 'https:' || !host || host === 'localhost' || host.endsWith('.localhost') || host === '::1' ||
      /^(127\.|10\.|192\.168\.|169\.254\.)/.test(host) || /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      host === '0.0.0.0' || host.endsWith('.local')) throw new Error('Custom provider URL must use a public HTTPS host');
  return url.toString().replace(/\/$/, '');
}
async function readError(response: Response) {
  const body = await response.text();
  try { const parsed = JSON.parse(body); return parsed.error?.message || parsed.message || body; } catch { return body || response.statusText; }
}
export async function completeWithProvider(profile: ProviderProfile, prompt: string, options: CompletionOptions = {}) {
  const config = PROVIDERS[profile.provider], model = profile.model || config.defaultModel;
  let response: Response;
  if (config.kind === 'anthropic') {
    response = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': profile.apiKey, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model, max_tokens: options.maxTokens || 600, temperature: options.temperature ?? 0.4, messages: [{ role: 'user', content: prompt }] }) });
  } else if (config.kind === 'gemini') {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(profile.apiKey)}`;
    response = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { maxOutputTokens: options.maxTokens || 600, temperature: options.temperature ?? 0.4 } }) });
  } else {
    const rawBase = profile.baseUrl || config.baseUrl;
    if (!rawBase) throw new Error('Add a base URL for your custom OpenAI-compatible provider');
    const base = profile.provider === 'custom' ? validateCustomUrl(rawBase) : rawBase;
    response = await fetch(endpoint(base), { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${profile.apiKey}` },
      body: JSON.stringify({ model, max_tokens: options.maxTokens || 600, temperature: options.temperature ?? 0.4, messages: [{ role: 'user', content: prompt }] }) });
  }
  if (!response.ok) throw new Error(`${config.name} request failed (${response.status}): ${await readError(response)}`);
  const data = await response.json();
  const content = config.kind === 'anthropic' ? data.content?.filter((part: any) => part.type === 'text').map((part: any) => part.text).join('\n')
    : config.kind === 'gemini' ? data.candidates?.[0]?.content?.parts?.map((part: any) => part.text || '').join('\n')
    : data.choices?.[0]?.message?.content;
  if (typeof content !== 'string' || !content.trim()) throw new Error('The provider returned an empty response');
  return content;
}
export async function generateForUser(userId: string | null, prompt: string, options: CompletionOptions = {}) {
  return completeWithProvider(await resolveProvider(userId), prompt, options);
}
export async function testProvider(profile: ProviderProfile) { return (await completeWithProvider(profile, 'Reply with exactly: connection successful', { maxTokens: 30, temperature: 0 })).trim(); }
export function isProviderId(value: string): value is ProviderId { return value in PROVIDERS; }
