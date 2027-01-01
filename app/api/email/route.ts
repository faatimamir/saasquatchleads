import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/auth';
import { getLeadById } from '@/lib/db';
import { generateForUser } from '@/lib/ai-provider';
import { isMekoConfigured, saveMekoMemory, searchMekoContext } from '@/lib/meko';

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== 'object' || !body.lead || typeof body.lead !== 'object' || typeof body.lead.company_name !== 'string' || !body.lead.company_name.trim()) {
    return NextResponse.json({ error: 'A valid lead with a company name is required' }, { status: 400 });
  }
  const lead = body.lead;
  const senderName = typeof body.senderName === 'string' ? body.senderName.slice(0, 120) : '';
  const senderCompany = typeof body.senderCompany === 'string' ? body.senderCompany.slice(0, 160) : '';
  const value_prop = typeof body.value_prop === 'string' ? body.value_prop.slice(0, 1000) : '';
  const isSavedLead = Boolean(lead?.saved_at);
  const user = isSavedLead ? await getSessionUser(req) : null;
  if (isSavedLead && !user) return NextResponse.json({ error: 'Please sign in to generate outreach for saved leads', code: 'UNAUTHENTICATED' }, { status: 401 });
  if (isSavedLead && !(await getLeadById(lead.id, user!.id))) return NextResponse.json({ error: 'Lead not found' }, { status: 404 });
  let mekoContext = '';
  let mekoSearchStatus: 'used' | 'not_configured' | 'unavailable' =
    isMekoConfigured() && !user ? 'used' : 'not_configured';
  if (isMekoConfigured() && !user) {
    try {
      mekoContext = await searchMekoContext(
        `Previous research, sales conversations, and outreach history for ${lead.company_name}.`,
      );
    } catch {
      mekoSearchStatus = 'unavailable';
    }
  }

  const prompt = `You are an expert cold email copywriter for B2B sales. Write a concise, personalized cold email.

Recipient Business:
- Company: ${lead.company_name}
- Industry: ${lead.industry}
- Location: ${lead.address}

Sender:
- Name: ${senderName || 'Alex'}
- Company: ${senderCompany || 'Your Company'}
- Value Proposition: ${value_prop || 'We help businesses grow through better lead generation'}

Rules:
- Subject line under 50 characters, intriguing but not clickbait
- Body: 3-4 short paragraphs, conversational, not salesy
- Reference something specific about their business or industry
- End with a low-friction CTA (15-min call)
- Do NOT use "I hope this email finds you well"

Respond with ONLY valid JSON, no markdown:
{
  "subject": "<email subject>",
  "body": "<full email body, use \\n\\n for paragraphs>"
}`;

  try {
    const text = await generateForUser(user?.id || null, prompt, { maxTokens: 600, temperature: 0.7 });
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) throw new Error('No JSON found in response');
    const result = JSON.parse(jsonMatch[0]);

    let mekoMemoryStatus: 'saved' | 'not_configured' | 'failed' =
      isMekoConfigured() && !user ? 'saved' : 'not_configured';
    if (isMekoConfigured() && !user) {
      try {
        await saveMekoMemory(
          `Outreach draft for ${lead.company_name} | Subject: ${result.subject} | Body: ${result.body}`,
        );
      } catch {
        mekoMemoryStatus = 'failed';
      }
    }

    return NextResponse.json({
      ...result,
      meko: { context_search: mekoSearchStatus, memory_save: mekoMemoryStatus },
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
