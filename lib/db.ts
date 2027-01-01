import { sql } from '@vercel/postgres';

let dbReady: Promise<void> | null = null;

export async function initDb() {
  if (!dbReady) dbReady = (async () => {
  await sql`
    CREATE TABLE IF NOT EXISTS saved_leads (
      id TEXT PRIMARY KEY, place_id TEXT NOT NULL, company_name TEXT NOT NULL,
      address TEXT DEFAULT '', phone TEXT DEFAULT '', website TEXT DEFAULT '',
      industry TEXT DEFAULT '', rating REAL DEFAULT 0, review_count INTEGER DEFAULT 0,
      maps_url TEXT DEFAULT '', ai_score INTEGER, ai_score_reason TEXT, ai_fit_level TEXT,
      talking_points TEXT, status TEXT NOT NULL DEFAULT 'New', notes TEXT NOT NULL DEFAULT '',
      enriched_email TEXT NOT NULL DEFAULT '', lead_tier TEXT DEFAULT 'Warm', duplicate_of TEXT,
      last_contacted TEXT, contact_count INTEGER DEFAULT 0, quality_score REAL DEFAULT 0,
      search_location TEXT DEFAULT '', saved_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;
  await sql`ALTER TABLE saved_leads ADD COLUMN IF NOT EXISTS search_location TEXT DEFAULT ''`;
  await sql`ALTER TABLE saved_leads ADD COLUMN IF NOT EXISTS user_id TEXT`;
  await sql`ALTER TABLE saved_leads DROP CONSTRAINT IF EXISTS saved_leads_place_id_key`;
  await sql`CREATE UNIQUE INDEX IF NOT EXISTS saved_leads_user_place_idx ON saved_leads (user_id, place_id)`;
  })().catch((error) => { dbReady = null; throw error; });
  await dbReady;
}

export async function getAllLeads(userId: string) {
  await initDb();
  const { rows } = await sql`SELECT * FROM saved_leads WHERE user_id = ${userId} ORDER BY saved_at DESC`;
  return rows;
}

export async function saveLead(lead: {
  id: string; place_id: string; company_name: string; address: string; phone: string;
  website: string; industry: string; rating: number; review_count: number;
  maps_url: string; search_location?: string;
}, userId: string) {
  await initDb();
  await sql`
    INSERT INTO saved_leads
      (id, user_id, place_id, company_name, address, phone, website, industry, rating, review_count, maps_url, search_location)
    VALUES
      (${lead.id}, ${userId}, ${lead.place_id}, ${lead.company_name}, ${lead.address},
       ${lead.phone}, ${lead.website}, ${lead.industry}, ${lead.rating},
       ${lead.review_count}, ${lead.maps_url}, ${lead.search_location || ''})
    ON CONFLICT (user_id, place_id) DO NOTHING
  `;
}

export async function deleteLead(id: string, userId: string) {
  await sql`DELETE FROM saved_leads WHERE id = ${id} AND user_id = ${userId}`;
}
export async function updateLeadScore(id: string, score: number, reason: string, fit_level: string, userId: string, talking_points?: string[]) {
  await sql`UPDATE saved_leads SET ai_score=${score}, ai_score_reason=${reason}, ai_fit_level=${fit_level}, talking_points=${JSON.stringify(talking_points ?? [])} WHERE id=${id} AND user_id=${userId}`;
}
export async function updateLeadStatus(id: string, status: string, userId: string) {
  await sql`UPDATE saved_leads SET status=${status} WHERE id=${id} AND user_id=${userId}`;
}
export async function updateLeadNotes(id: string, notes: string, userId: string) {
  await sql`UPDATE saved_leads SET notes=${notes} WHERE id=${id} AND user_id=${userId}`;
}
export async function updateLeadEnrichment(id: string, enriched_email: string, userId: string) {
  await sql`UPDATE saved_leads SET enriched_email=${enriched_email} WHERE id=${id} AND user_id=${userId}`;
}
export async function updateLeadTier(id: string, tier: 'Hot'|'Warm'|'Cold', userId: string) {
  await sql`UPDATE saved_leads SET lead_tier=${tier} WHERE id=${id} AND user_id=${userId}`;
}
export async function updateQualityScore(id: string, score: number, userId: string) {
  await sql`UPDATE saved_leads SET quality_score=${score} WHERE id=${id} AND user_id=${userId}`;
}
export async function recordContact(id: string, userId: string) {
  await sql`UPDATE saved_leads SET contact_count=contact_count+1, last_contacted=NOW() WHERE id=${id} AND user_id=${userId}`;
}
export async function markAsDuplicate(id: string, duplicateOf: string, userId: string) {
  await sql`UPDATE saved_leads SET duplicate_of=${duplicateOf} WHERE id=${id} AND user_id=${userId}`;
}
export async function getLeadsByTier(tier: 'Hot'|'Warm'|'Cold', userId: string) {
  const { rows } = await sql`SELECT * FROM saved_leads WHERE user_id=${userId} AND lead_tier=${tier} AND duplicate_of IS NULL ORDER BY ai_score DESC NULLS LAST`;
  return rows;
}
export async function getLeadById(id: string, userId: string) {
  const { rows } = await sql`SELECT * FROM saved_leads WHERE id=${id} AND user_id=${userId} LIMIT 1`;
  return rows[0] ?? null;
}
export async function findDuplicates(lead: {company_name:string;website:string;phone:string}, userId: string) {
  const { rows } = await sql`
    SELECT * FROM saved_leads WHERE user_id=${userId} AND duplicate_of IS NULL AND (
      LOWER(company_name)=LOWER(${lead.company_name}) OR
      (website=${lead.website} AND website!='') OR (phone=${lead.phone} AND phone!='')
    ) LIMIT 5
  `;
  return rows;
}
export async function getAnalytics(userId: string) {
  const [total,byTier,byStatus,avgScore,contacted]=await Promise.all([
    sql`SELECT COUNT(*) AS count FROM saved_leads WHERE user_id=${userId} AND duplicate_of IS NULL`,
    sql`SELECT lead_tier,COUNT(*) AS count FROM saved_leads WHERE user_id=${userId} AND duplicate_of IS NULL GROUP BY lead_tier`,
    sql`SELECT status,COUNT(*) AS count FROM saved_leads WHERE user_id=${userId} AND duplicate_of IS NULL GROUP BY status`,
    sql`SELECT AVG(ai_score) AS avg_score FROM saved_leads WHERE user_id=${userId} AND ai_score IS NOT NULL AND duplicate_of IS NULL`,
    sql`SELECT COUNT(*) AS count FROM saved_leads WHERE user_id=${userId} AND status='Contacted' AND duplicate_of IS NULL`,
  ]);
  return { total:Number(total.rows[0].count), byTier:Object.fromEntries(byTier.rows.map(r=>[r.lead_tier,Number(r.count)])), byStatus:Object.fromEntries(byStatus.rows.map(r=>[r.status,Number(r.count)])), avgScore:avgScore.rows[0].avg_score||0, contacted:Number(contacted.rows[0].count) };
}
