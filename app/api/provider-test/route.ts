import { NextRequest, NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth';
import { PROVIDERS, ProviderId } from '@/lib/provider-settings';
import { isProviderId, testProvider } from '@/lib/ai-provider';
export async function POST(req: NextRequest) {
  const { user, response } = await requireSession(req); if (!user) return response;
  try {
    const body = await req.json();
    if (!isProviderId(body.provider)) return NextResponse.json({ error: 'Choose a supported provider' }, { status: 400 });
    const provider = body.provider as ProviderId;
    if (typeof body.apiKey !== 'string' || body.apiKey.length < 10) return NextResponse.json({ error: 'Enter an API key before testing' }, { status: 400 });
    if (typeof body.model !== 'string' || !body.model.trim()) return NextResponse.json({ error: 'Enter a model ID' }, { status: 400 });
    if (provider === 'custom' && (typeof body.baseUrl !== 'string' || !/^https:\/\//i.test(body.baseUrl))) return NextResponse.json({ error: 'Custom providers require an HTTPS base URL' }, { status: 400 });
    const message = await testProvider({ provider, apiKey: body.apiKey, model: body.model, baseUrl: body.baseUrl || PROVIDERS[provider].baseUrl });
    return NextResponse.json({ success: true, message });
  } catch (error: any) { return NextResponse.json({ error: error.message || 'Provider connection failed' }, { status: 400 }); }
}
