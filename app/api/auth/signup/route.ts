import { NextRequest, NextResponse } from 'next/server';
import { attachSession, registerUser } from '@/lib/auth';

export async function POST(req: NextRequest) {
  try {
    const { name, email, password } = await req.json();
    if (typeof name !== 'string' || !name.trim() || name.trim().length > 80 || typeof email !== 'string' || !email.trim() || typeof password !== 'string' || !password) return NextResponse.json({ error: 'Enter a name, valid email, and password' }, { status: 400 });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return NextResponse.json({ error: 'Enter a valid email address' }, { status: 400 });
    if (password.length < 8 || password.length > 128) return NextResponse.json({ error: 'Password must be between 8 and 128 characters' }, { status: 400 });
    const user = await registerUser(String(name), String(email), String(password));
    return attachSession(NextResponse.json({ user }), user.id);
  } catch (error: any) {
    const status = error.message?.includes('already exists') ? 409 : 500;
    return NextResponse.json({ error: error.message || 'Could not create account' }, { status });
  }
}
