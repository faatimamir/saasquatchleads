import { NextRequest, NextResponse } from 'next/server';
import { attachSession, authenticateUser } from '@/lib/auth';

export async function POST(req: NextRequest) {
  try {
    const { email, password } = await req.json();
    if (!email || !password) return NextResponse.json({ error: 'Email and password are required' }, { status: 400 });
    const user = await authenticateUser(String(email), String(password));
    if (!user) return NextResponse.json({ error: 'Invalid email or password' }, { status: 401 });
    return attachSession(NextResponse.json({ user }), user.id);
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Could not sign in' }, { status: 500 });
  }
}
