import { NextRequest, NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth';
import { getUserGroqKey, saveUserGroqKey, listProviderProfiles, getActiveProviderId, saveProviderProfile, removeProviderProfile, setActiveProvider, PROVIDERS, ProviderId } from '@/lib/provider-settings';
import { isProviderId } from '@/lib/ai-provider';

export async function GET(req: NextRequest) {
  const { user, response } = await requireSession(req); if (!user) return response;
  try {
    const [profiles, activeProvider, legacyGroq] = await Promise.all([listProviderProfiles(user.id), getActiveProviderId(user.id), getUserGroqKey(user.id)]);
    return NextResponse.json({ profiles, activeProvider, groqKeyConfigured: !!legacyGroq, serverKeyAvailable: !!process.env.GROQ_API_KEY,
      providers: Object.entries(PROVIDERS).map(([id, p]) => ({ id, name: p.name, defaultModel: p.defaultModel, requiresBaseUrl: id === 'custom' })) });
  } catch (error: any) { return NextResponse.json({ error: error.message }, { status: 500 }); }
}
export async function PUT(req: NextRequest) {
  const { user, response } = await requireSession(req); if (!user) return response;
  try {
    const body = await req.json();
    if (body.groqApiKey !== undefined) {
      if (body.remove) await saveUserGroqKey(user.id, null);
      else {
        if (typeof body.groqApiKey !== 'string' || body.groqApiKey.trim().length < 20 || body.groqApiKey.length > 500) return NextResponse.json({ error: 'Enter a valid Groq API key' }, { status: 400 });
        await saveUserGroqKey(user.id, body.groqApiKey.trim());
      }
      return NextResponse.json({ success: true, groqKeyConfigured: !body.remove });
    }
    if (body.activeProvider !== undefined) {
      if (body.activeProvider === null) return NextResponse.json({ error: 'Select a connected provider' }, { status: 400 });
      if (!isProviderId(body.activeProvider)) return NextResponse.json({ error: 'Unsupported provider' }, { status: 400 });
      if (!(await listProviderProfiles(user.id)).some(p => p.provider === body.activeProvider)) return NextResponse.json({ error: 'Save an API key for this provider before selecting it' }, { status: 400 });
      await setActiveProvider(user.id, body.activeProvider as ProviderId);
      return NextResponse.json({ success: true, activeProvider: body.activeProvider });
    }
    const { provider, apiKey, model, baseUrl } = body;
    if (!isProviderId(provider)) return NextResponse.json({ error: 'Choose a supported provider' }, { status: 400 });
    if (typeof model !== 'string' || !model.trim() || model.length > 200) return NextResponse.json({ error: 'Enter a valid model ID' }, { status: 400 });
    if (provider === 'custom' && (typeof baseUrl !== 'string' || !/^https:\/\//i.test(baseUrl))) return NextResponse.json({ error: 'Custom providers require an HTTPS base URL' }, { status: 400 });
    if (typeof apiKey !== 'string' || (!apiKey.trim() && !(await listProviderProfiles(user.id)).some(p => p.provider === provider))) return NextResponse.json({ error: 'Enter an API key' }, { status: 400 });
    await saveProviderProfile(user.id, { provider, apiKey: typeof apiKey === 'string' ? apiKey : '', model: model.trim(), baseUrl: typeof baseUrl === 'string' ? baseUrl.trim() : undefined });
    return NextResponse.json({ success: true, profiles: await listProviderProfiles(user.id), activeProvider: await getActiveProviderId(user.id) });
  } catch (error: any) { return NextResponse.json({ error: error.message || 'Could not save provider settings' }, { status: 500 }); }
}
export async function DELETE(req: NextRequest) {
  const { user, response } = await requireSession(req); if (!user) return response;
  try {
    const provider = new URL(req.url).searchParams.get('provider') || '';
    if (!isProviderId(provider)) return NextResponse.json({ error: 'Unsupported provider' }, { status: 400 });
    await removeProviderProfile(user.id, provider);
    return NextResponse.json({ success: true, profiles: await listProviderProfiles(user.id), activeProvider: await getActiveProviderId(user.id) });
  } catch (error: any) { return NextResponse.json({ error: error.message }, { status: 500 }); }
}
