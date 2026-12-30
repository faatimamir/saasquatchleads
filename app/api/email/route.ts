import { NextRequest, NextResponse } from 'next/server';
import Groq from 'groq-sdk';
import { isMekoConfigured, saveMekoMemory, searchMekoContext } from '@/lib/meko';

export async function POST(req: NextRequest) {
  const { lead, senderName, senderCompany, value_prop } = await req.json();

  if (!process.env.GROQ_API_KEY) {
    return NextResponse.json({ error: 'GROQ_API_KEY not configured' }, { status: 500 });
  }

  const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });

  let mekoContext = '';
  let mekoSearchStatus: 'used' | 'not_configured' | 'unavailable' =
    isMekoConfigured() ? 'used' : 'not_configured';
  if (isMekoConfigured()) {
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
    const completion = await groq.chat.completions.create({
      model: 'llama-3.3-70b-versatile',
      max_tokens: 600,
      temperature: 0.7,
      messages: [{ role: 'user', content: prompt }],
    });

    const text = completion.choices[0].message.content || '';
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) throw new Error('No JSON found in response');
    const result = JSON.parse(jsonMatch[0]);

    let mekoMemoryStatus: 'saved' | 'not_configured' | 'failed' =
      isMekoConfigured() ? 'saved' : 'not_configured';
    if (isMekoConfigured()) {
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
