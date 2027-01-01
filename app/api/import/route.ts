import { NextRequest, NextResponse } from 'next/server';
import { createHash } from 'node:crypto';
import Papa from 'papaparse';
import { saveLead, getAllLeads } from '@/lib/db';
import { requireSession } from '@/lib/auth';

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_ROWS = 5000;

function normalizeKey(value: string): string {
  return value.toLowerCase().trim().replace(/[\s\-\/]+/g, '_').replace(/[^a-z0-9_]/g, '');
}
function normalizeName(value: string): string {
  return value.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
}
function normalizePhone(value: string): string { return value.replace(/\D/g, ''); }
function normalizeWebsite(value: string): string {
  if (!value.trim()) return '';
  try {
    const parsed = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
    if (!['http:', 'https:'].includes(parsed.protocol)) return '';
    return parsed.hostname.toLowerCase().replace(/^www\./, '');
  } catch { return ''; }
}
function value(row: Record<string, string>, ...keys: string[]): string {
  for (const key of keys) {
    const result = row[normalizeKey(key)] ?? '';
    if (result.trim()) return result.trim();
  }
  return '';
}
function stableId(identity: string): string {
  return createHash('sha256').update(identity).digest('hex').slice(0, 32);
}

export async function POST(req: NextRequest) {
  const { user, response } = await requireSession(req);
  if (!user) return response;
  try {
    const formData = await req.formData();
    const file = formData.get('file');
    if (!(file instanceof File)) return NextResponse.json({ error: 'Choose a CSV file' }, { status: 400 });
    if (!file.name.toLowerCase().endsWith('.csv')) return NextResponse.json({ error: 'Only .csv files are supported' }, { status: 415 });
    if (file.size === 0) return NextResponse.json({ error: 'The CSV file is empty' }, { status: 400 });
    if (file.size > MAX_FILE_BYTES) return NextResponse.json({ error: 'CSV files must be 5 MB or smaller' }, { status: 413 });

    const parsed = Papa.parse<Record<string, string>>(await file.text(), {
      header: true,
      skipEmptyLines: 'greedy',
      transformHeader: normalizeKey,
      transform: (cell) => String(cell ?? '').trim(),
    });
    if (!parsed.meta.fields?.length) return NextResponse.json({ error: 'CSV must include a header row' }, { status: 400 });
    if (parsed.errors.some((error) => error.code !== 'TooManyFields' && error.code !== 'TooFewFields')) {
      return NextResponse.json({ error: 'The CSV could not be parsed. Check its quoting and column structure.', details: parsed.errors.slice(0, 5).map(e => e.message) }, { status: 400 });
    }
    if (parsed.data.length > MAX_ROWS) return NextResponse.json({ error: `Import is limited to ${MAX_ROWS.toLocaleString()} rows per file` }, { status: 413 });

    const existing = await getAllLeads(user.id) as any[];
    const names = new Set(existing.map(lead => `${normalizeName(String(lead.company_name || ''))}:${normalizeName(String(lead.address || ''))}`).filter(Boolean));
    const websites = new Set(existing.map(lead => normalizeWebsite(String(lead.website || ''))).filter(Boolean));
    const phones = new Set(existing.map(lead => normalizePhone(String(lead.phone || ''))).filter(Boolean));
    let imported = 0, skipped = 0, invalid = 0;
    const errors: string[] = [];

    for (let index = 0; index < parsed.data.length; index++) {
      const row = parsed.data[index] || {};
      const companyName = value(row, 'company_name', 'company', 'name', 'account_name', 'business_name', 'organisation', 'organization');
      if (!companyName) { invalid++; if (errors.length < 5) errors.push(`Row ${index + 2}: company name is missing`); continue; }

      const phone = value(row, 'phone', 'company_phone', 'telephone', 'mobile', 'phone_number');
      const website = value(row, 'website', 'url', 'web', 'domain', 'homepage');
      const domain = normalizeWebsite(website);
      const phoneKey = normalizePhone(phone);
      const address = value(row, 'address', 'location', 'street', 'full_address');
      const nameKey = `${normalizeName(companyName)}:${normalizeName(address)}`;
      if (website && !domain) { invalid++; if (errors.length < 5) errors.push(`Row ${index + 2}: website URL is invalid`); continue; }
      if ((domain && websites.has(domain)) || (phoneKey && phones.has(phoneKey)) || (nameKey && names.has(nameKey))) {
        skipped++;
        continue;
      }

      const ratingRaw = value(row, 'rating', 'stars');
      const reviewsRaw = value(row, 'review_count', 'reviews');
      const rating = ratingRaw ? Number(ratingRaw) : 0;
      const reviewCount = reviewsRaw ? Number.parseInt(reviewsRaw, 10) : 0;
      if (!Number.isFinite(rating) || rating < 0 || rating > 5 || !Number.isFinite(reviewCount) || reviewCount < 0) {
        invalid++; if (errors.length < 5) errors.push(`Row ${index + 2}: rating or review count is invalid`); continue;
      }

      const industry = value(row, 'industry', 'sector', 'type', 'category', 'business_type');
      const identity = domain ? `domain:${domain}` : phoneKey ? `phone:${phoneKey}` : `name:${nameKey}|address:${normalizeName(address)}|industry:${normalizeName(industry)}`;
      const id = `import_${stableId(`${user.id}|${identity}`)}`;
      const lead = {
        id, place_id: id, company_name: companyName, address, phone, website, industry,
        rating, review_count: reviewCount,
        maps_url: value(row, 'maps_url', 'google_maps', 'map_url', 'maps_link'),
      };
      const inserted = await saveLead(lead, user.id);
      if (!inserted) { skipped++; continue; }
      imported++;
      names.add(nameKey);
      if (domain) websites.add(domain);
      if (phoneKey) phones.add(phoneKey);
    }

    return NextResponse.json({ imported, skipped, invalid, total: parsed.data.length, errors });
  } catch (error: any) {
    const requestId = crypto.randomUUID();
    console.error(JSON.stringify({ event: 'lead_import_failed', requestId, message: error?.message || 'Unknown error' }));
    return NextResponse.json({ error: 'Could not import this CSV', requestId }, { status: 500 });
  }
}
