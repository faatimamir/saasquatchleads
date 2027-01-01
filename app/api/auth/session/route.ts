import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/auth';

export async function GET(req: NextRequest) {
  try { return NextResponse.json({ user: await getSessionUser(req) }); }
  catch (error: any) { return NextResponse.json({ error: error.message || 'Session check failed' }, { status: 500 }); }
}
