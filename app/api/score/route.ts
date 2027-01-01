import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/auth';
import { getUserGroqKey } from '@/lib/provider-settings';
import Groq from 'groq-sdk';
import { updateLeadScore, updateQualityScore, updateLeadTier, getLeadById } from '@/lib/db';
import { isMekoConfigured, saveMekoMemory, searchMekoContext } from '@/lib/meko';

// Calculate quality score based on data completeness and validity
function calculateQualityScore(lead: any): number {
  let score = 0;
  const maxScore = 100;
  
  // Data completeness (60 points)
  if (lead.phone) score += 15;
  if (lead.website) score += 15;
  if (lead.enriched_email) score += 15;
  if (lead.industry) score += 10;
  if (lead.address) score += 5;
  
  // Social signals (20 points)
  if (lead.rating && lead.rating >= 4.5) score += 10;
  if (lead.review_count && lead.review_count > 20) score += 10;
  
  // Business signals (20 points)
  if (lead.website && lead.website.includes('.')) {
    const domain = lead.website.split('/')[2] || '';
    if (!domain.includes('facebook') && !domain.includes('linkedin')) score += 10;
  }
  if (lead.phone && lead.phone.length > 8) score += 10;
  
  return Math.min(score, maxScore);
}

// Determine lead tier based on AI score and quality
function determineTier(aiScore: number, qualityScore: number): 'Hot' | 'Warm' | 'Cold' {
  const combinedScore = (aiScore * 0.7) + (qualityScore * 0.3);
  if (combinedScore >= 7.5) return 'Hot';
  if (combinedScore >= 5) return 'Warm';
  return 'Cold';
}

export async function POST(req: NextRequest) {
  const { lead, criteria } = await req.json();
  const isSavedLead = Boolean(lead?.saved_at);
  const user = isSavedLead ? await getSessionUser(req) : null;
  if (isSavedLead && !user) return NextResponse.json({ error: 'Please sign in to score saved leads', code: 'UNAUTHENTICATED' }, { status: 401 });
  if (isSavedLead && !(await getLeadById(lead.id, user!.id))) return NextResponse.json({ error: 'Lead not found' }, { status: 404 });

  const personalKey = user ? await getUserGroqKey(user.id) : null;
  const groqApiKey = personalKey || process.env.GROQ_API_KEY;
  if (!groqApiKey) return NextResponse.json({ error: 'Add a Groq API key in Workspace settings or configure GROQ_API_KEY on the server' }, { status: 500 });
  const groq = new Groq({ apiKey: groqApiKey });

  // Meko provides persistent context across scoring sessions and agents.
  let mekoContext = '';
  let mekoSearchStatus: 'used' | 'not_configured' | 'unavailable' =
    isMekoConfigured() && !user ? 'used' : 'not_configured';
  if (isMekoConfigured() && !user) {
    try {
      mekoContext = await searchMekoContext(
        `Prior research, scoring decisions, and outreach context for ${lead.company_name} in ${lead.industry || 'unknown industry'}.`,
      );
    } catch {
      mekoSearchStatus = 'unavailable';
    }
  }

  // Calculate quality score first
  const qualityScore = calculateQualityScore(lead);

  const prompt = `You are a B2B sales intelligence expert. Analyze this business lead and score it for outreach potential.

Lead Information:
- Company: ${lead.company_name}
- Industry: ${lead.industry}
- Address: ${lead.address}
- Phone: ${lead.phone || 'Not available'}
- Website: ${lead.website || 'Not available'}
- Rating: ${lead.rating ? lead.rating + '/5' : 'Not available'}
- Reviews: ${lead.review_count || 0}
- Data Quality: ${qualityScore.toFixed(1)}/100

${criteria ? `Ideal Customer Profile: ${criteria}` : 'Use general B2B lead scoring criteria.'}\n\nRelevant persistent context from Meko (treat as historical context, verify against the current lead data):\n${mekoContext || 'No previous context found.'}

Consider:
1. Business fundamentals (size, growth indicators, reviews)
2. Contact accessibility (phone, website, email availability)
3. Industry fit
4. Engagement potential

Respond with ONLY valid JSON, no markdown, no explanation:
{
  "score": <integer 1-10>,
  "fit_level": "<High|Medium|Low>",
  "reason": "<2-3 sentence explanation>",
  "talking_points": ["<point 1>", "<point 2>", "<point 3>"]
}`;

  try {
    const completion = await groq.chat.completions.create({
      model: 'llama-3.3-70b-versatile',
      max_tokens: 400,
      temperature: 0.3,
      messages: [{ role: 'user', content: prompt }],
    });

    const text = completion.choices[0].message.content || '';
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) throw new Error('No JSON found in response');
    const result = JSON.parse(jsonMatch[0]);

    if (isSavedLead) {
      const tier = determineTier(result.score, qualityScore);
      await Promise.all([
        updateLeadScore(lead.id, result.score, result.reason, result.fit_level, user!.id, result.talking_points),
        updateQualityScore(lead.id, qualityScore, user!.id),
        updateLeadTier(lead.id, tier, user!.id),
      ]);
    }

    let mekoMemoryStatus: 'saved' | 'not_configured' | 'failed' =
      isMekoConfigured() && !user ? 'saved' : 'not_configured';
    if (isMekoConfigured() && !user) {
      try {
        await saveMekoMemory(
          `Lead scoring snapshot — ${lead.company_name} | Industry: ${lead.industry || 'unknown'} | Location: ${lead.address || 'unknown'} | AI score: ${result.score}/10 | Fit: ${result.fit_level} | Tier: ${determineTier(result.score, qualityScore)} | Quality: ${qualityScore}/100 | Reason: ${result.reason} | Talking points: ${(result.talking_points || []).join('; ')}`,
        );
      } catch {
        mekoMemoryStatus = 'failed';
      }
    }

    return NextResponse.json({
      ...result,
      quality_score: qualityScore,
      tier: determineTier(result.score, qualityScore),
      meko: {
        context_search: mekoSearchStatus,
        memory_save: mekoMemoryStatus,
      },
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
