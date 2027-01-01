import { NextResponse } from 'next/server';
import { sql } from '@vercel/postgres';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await sql`SELECT 1`;
    return NextResponse.json({ status: 'ok', checks: { database: 'ok' }, timestamp: new Date().toISOString() });
  } catch {
    return NextResponse.json({ status: 'degraded', checks: { database: 'unavailable' }, timestamp: new Date().toISOString() }, { status: 503 });
  }
}
