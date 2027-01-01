import { NextRequest, NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth';
import { getUserGroqKey, saveUserGroqKey } from '@/lib/provider-settings';

export async function GET(req: NextRequest) {
  const { user, response } = await requireSession(req); if (!user) return response;
  try { return NextResponse.json({ groqKeyConfigured: !!(await getUserGroqKey(user.id)), serverKeyAvailable: !!process.env.GROQ_API_KEY }); }
  catch (error: any) { return NextResponse.json({ error: error.message }, { status: 500 }); }
}
export async function PUT(req: NextRequest) {
  const { user, response } = await requireSession(req); if (!user) return response;
  try {
    const { groqApiKey, remove } = await req.json();
    if (remove) await saveUserGroqKey(user.id, null);
    else {
      if (typeof groqApiKey !== 'string' || groqApiKey.trim().length < 20 || groqApiKey.length > 500) return NextResponse.json({ error: 'Enter a valid Groq API key' }, { status: 400 });
      await saveUserGroqKey(user.id, groqApiKey.trim());
    }
    return NextResponse.json({ success: true, groqKeyConfigured: !remove });
  } catch (error: any) { return NextResponse.json({ error: error.message || 'Could not save provider settings' }, { status: 500 }); }
}
