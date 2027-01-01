import { PROVIDERS, ProviderId, ProviderProfile, resolveProvider } from '@/lib/provider-settings';
type CompletionOptions = { maxTokens?: number; temperature?: number };
function endpoint(baseUrl: string) { const clean = baseUrl.replace(/\/+$/, ''); return clean.endsWith('/chat/completions') ? clean : clean + '/chat/completions'; }
async function readError(response: Response) {
  const body = await response.text();
  try { const parsed = JSON.parse(body); return parsed.error?.message || parsed.message || body; } catch { return body || response.statusText; }
}
export async function completeWithProvider(profile: ProviderProfile, prompt: string, options: CompletionOptions = {}) {
  const config = PROVIDERS[profile.provider], model = profile.model || config.defaultModel;
  let response: Response;
  if (config.kind === 'anthropic') {
    response = await fetchProvider('https://api.anthropic.com/v1/messages', { method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': profile.apiKey, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model, max_tokens: options.maxTokens || 600, temperature: options.temperature ?? 0.4, messages: [{ role: 'user', content: prompt }] }) });
  } else if (config.kind === 'gemini') {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(profile.apiKey)}`;
    response = await fetchProvider(url, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { maxOutputTokens: options.maxTokens || 600, temperature: options.temperature ?? 0.4 } }) });
  } else {
    const base = config.baseUrl;
    if (!base) throw new Error('Provider endpoint is not configured');
    response = await fetchProvider(endpoint(base), { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${profile.apiKey}` },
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
