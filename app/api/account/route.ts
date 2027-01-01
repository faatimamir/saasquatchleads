import { NextRequest, NextResponse } from 'next/server';
import { sql } from '@vercel/postgres';
import { requireSession, initAuthDb } from '@/lib/auth';

export async function GET(req: NextRequest) {
  const { user, response } = await requireSession(req); if (!user) return response;
  return NextResponse.json({ user });
}
export async function PATCH(req: NextRequest) {
  const { user, response } = await requireSession(req); if (!user) return response;
  try {
    const { name } = await req.json();
    if (typeof name !== 'string' || !name.trim() || name.trim().length > 80) return NextResponse.json({ error: 'Name must be between 1 and 80 characters' }, { status: 400 });
    await initAuthDb();
    const { rows } = await sql`UPDATE app_users SET name=${name.trim()} WHERE id=${user.id} RETURNING id,name,email`;
    return NextResponse.json({ user: rows[0] });
  } catch (error: any) { return NextResponse.json({ error: error.message || 'Could not update profile' }, { status: 500 }); }
}
