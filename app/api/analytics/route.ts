import { NextRequest, NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth';
import { getAnalytics } from '@/lib/db';

export async function GET(req: NextRequest) {
  const { user, response } = await requireSession(req);
  if (!user) return response;
  try {
    const analytics = await getAnalytics(user.id);
    const total = analytics.total;
    const byTier = analytics.byTier;
    const hot = byTier.Hot || { count: 0, avgScore: 0 };
    const warm = byTier.Warm || { count: 0, avgScore: 0 };
    const cold = byTier.Cold || { count: 0, avgScore: 0 };
    const percentage = (count: number) => ((count / Math.max(total, 1)) * 100).toFixed(1) + '%';
    const avgQuality = await getAverageQualityScore(user.id);
    return NextResponse.json({
      overview: {
        totalLeads: total,
        avgScore: analytics.avgScore.toFixed(1),
        avgQualityScore: avgQuality.toFixed(1),
        contactRate: percentage(analytics.contacted),
        contacted: analytics.contacted,
      },
      segmentation: {
        hot: { count: hot.count, percentage: percentage(hot.count), avgScore: hot.avgScore.toFixed(1) },
        warm: { count: warm.count, percentage: percentage(warm.count), avgScore: warm.avgScore.toFixed(1) },
        cold: { count: cold.count, percentage: percentage(cold.count), avgScore: cold.avgScore.toFixed(1) },
      },
      byStatus: analytics.byStatus,
      topIndustries: analytics.topIndustries,
      recommendations: generateRecommendations(hot.count, warm.count, cold.count, analytics.contacted, total),
    });
  } catch (err: any) {
    const requestId = crypto.randomUUID();
    console.error(JSON.stringify({ event: 'analytics_failed', requestId, message: err?.message || 'Unknown error' }));
    return NextResponse.json({ error: 'Could not load analytics', requestId }, { status: 500 });
  }
}

async function getAverageQualityScore(userId: string): Promise<number> {
  const { sql } = await import('@vercel/postgres');
  const { rows } = await sql`SELECT AVG(quality_score) AS avg_score FROM saved_leads WHERE user_id=${userId} AND duplicate_of IS NULL`;
  return Number(rows[0]?.avg_score || 0);
}

function generateRecommendations(hot: number, warm: number, cold: number, contacted: number, total: number) {
  const recommendations: { priority: string; message: string }[] = [];
  if (hot === 0) recommendations.push({ priority: 'high', message: 'No hot leads yet. Score your saved leads to identify high-potential prospects.' });
  else if (hot < 5) recommendations.push({ priority: 'medium', message: `Only ${hot} hot lead${hot === 1 ? '' : 's'}. Review your top warm leads for outreach.` });
  if (contacted < Math.min(hot, 3)) recommendations.push({ priority: 'high', message: 'You have hot leads that have not been contacted. Start outreach to move them forward.' });
  if (total > 0 && cold > total * 0.5) recommendations.push({ priority: 'medium', message: 'More than half of your leads are cold. Review your ICP or enrich incomplete records.' });
  if (!recommendations.length) recommendations.push({ priority: 'low', message: 'Your pipeline has no immediate warning signs. Keep lead statuses and outreach activity up to date.' });
  return recommendations;
}
