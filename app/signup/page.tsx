'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, LockKeyhole, Mail, UserRound, Zap } from 'lucide-react';

export default function SignupPage() {
  const router = useRouter();
  const [name,setName] = useState(''); const [email,setEmail] = useState(''); const [password,setPassword] = useState('');
  const [error,setError] = useState(''); const [loading,setLoading] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setError(''); setLoading(true);
    try {
      const res = await fetch('/api/auth/signup',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name,email,password})});
      const data = await res.json(); if(!res.ok) throw new Error(data.error || 'Could not create account');
      router.replace('/dashboard'); router.refresh();
    } catch(err:any) { setError(err.message); } finally { setLoading(false); }
  }
  return <main className="min-h-[calc(100vh-64px)] flex items-center justify-center px-4 py-12"><div className="w-full max-w-md">
    <div className="text-center mb-8"><div className="w-12 h-12 bg-emerald-500 rounded-2xl grid place-items-center mx-auto mb-4"><Zap className="w-6 h-6 text-white"/></div><h1 className="text-2xl font-bold text-white">Create your workspace</h1><p className="text-gray-400 mt-2">Save leads and manage your own sales pipeline.</p></div>
    <form onSubmit={submit} className="bg-gray-900 border border-gray-800 rounded-2xl p-7 space-y-5">
      {error && <p role="alert" className="text-sm text-red-400 bg-red-500/10 border border-red-500/20 rounded-lg p-3">{error}</p>}
      <label className="block text-sm text-gray-300">Full name<div className="relative mt-2"><UserRound className="absolute left-3 top-3 w-4 h-4 text-gray-500"/><input required maxLength={80} autoComplete="name" value={name} onChange={e=>setName(e.target.value)} className="w-full bg-gray-950 border border-gray-700 rounded-lg pl-10 pr-3 py-2.5 text-white outline-none focus:border-emerald-500" placeholder="Your name"/></div></label>
      <label className="block text-sm text-gray-300">Work email<div className="relative mt-2"><Mail className="absolute left-3 top-3 w-4 h-4 text-gray-500"/><input required type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} className="w-full bg-gray-950 border border-gray-700 rounded-lg pl-10 pr-3 py-2.5 text-white outline-none focus:border-emerald-500" placeholder="you@company.com"/></div></label>
      <label className="block text-sm text-gray-300">Password<div className="relative mt-2"><LockKeyhole className="absolute left-3 top-3 w-4 h-4 text-gray-500"/><input required minLength={8} type="password" autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)} className="w-full bg-gray-950 border border-gray-700 rounded-lg pl-10 pr-3 py-2.5 text-white outline-none focus:border-emerald-500" placeholder="At least 8 characters"/></div></label>
      <button disabled={loading} className="w-full flex items-center justify-center gap-2 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-gray-950 font-semibold rounded-lg py-3">{loading?'Creating account…':'Create account'} <ArrowRight className="w-4 h-4"/></button>
      <p className="text-sm text-center text-gray-400">Already have an account? <Link href="/login" className="text-emerald-400 hover:text-emerald-300">Sign in</Link></p>
    </form>
    <p className="text-xs text-gray-600 text-center mt-5"><Link href="/" className="hover:text-gray-400">Back to public lead discovery</Link></p>
  </div></main>;
}
