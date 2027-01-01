'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { KeyRound, UserRound, Save, Trash2, ArrowLeft } from 'lucide-react';

export default function SettingsPage() {
  const router=useRouter();
  const [name,setName]=useState(''); const [email,setEmail]=useState('');
  const [key,setKey]=useState(''); const [hasKey,setHasKey]=useState(false); const [serverKey,setServerKey]=useState(false);
  const [message,setMessage]=useState(''); const [error,setError]=useState(''); const [busy,setBusy]=useState(false);
  useEffect(()=>{ (async()=>{
    const [a,s]=await Promise.all([fetch('/api/account'),fetch('/api/settings')]);
    if(a.status===401||s.status===401){router.replace('/login');return;}
    const ad=await a.json(); const sd=await s.json();
    setName(ad.user?.name||'');setEmail(ad.user?.email||'');setHasKey(!!sd.groqKeyConfigured);setServerKey(!!sd.serverKeyAvailable);
  })(); },[router]);
  async function saveProfile(e:React.FormEvent){e.preventDefault();setBusy(true);setError('');setMessage('');
    try{const r=await fetch('/api/account',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({name})});const d=await r.json();if(!r.ok)throw new Error(d.error);setMessage('Profile updated.');}
    catch(e:any){setError(e.message);}finally{setBusy(false);}
  }
  async function saveKey(remove=false){setBusy(true);setError('');setMessage('');
    try{const r=await fetch('/api/settings',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(remove?{remove:true}:{groqApiKey:key})});const d=await r.json();if(!r.ok)throw new Error(d.error);setHasKey(!remove);setKey('');setMessage(remove?'Personal Groq key removed.':'Groq key saved securely.');}
    catch(e:any){setError(e.message);}finally{setBusy(false);}
  }
  return <main className="max-w-4xl mx-auto px-4 sm:px-6 py-10 space-y-7">
    <div><Link href="/dashboard" className="inline-flex items-center gap-2 text-sm text-gray-400 hover:text-white mb-4"><ArrowLeft className="w-4 h-4"/>Back to dashboard</Link><h1 className="text-3xl font-bold text-white">Workspace settings</h1><p className="text-gray-400 mt-1">Manage your profile and AI provider credentials.</p></div>
    {error&&<p role="alert" className="bg-red-500/10 border border-red-500/20 text-red-400 rounded-lg p-3 text-sm">{error}</p>}
    {message&&<p role="status" className="bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 rounded-lg p-3 text-sm">{message}</p>}
    <section className="bg-gray-900 border border-gray-800 rounded-2xl p-6"><div className="flex items-center gap-3 mb-5"><div className="w-10 h-10 rounded-xl bg-gray-800 grid place-items-center"><UserRound className="w-5 h-5 text-emerald-400"/></div><div><h2 className="font-semibold text-white">Profile</h2><p className="text-xs text-gray-500">Your workspace identity</p></div></div>
      <form onSubmit={saveProfile} className="space-y-4"><label className="block text-sm text-gray-300">Full name<input value={name} onChange={e=>setName(e.target.value)} maxLength={80} required className="mt-2 w-full bg-gray-950 border border-gray-700 rounded-lg px-3 py-2.5 text-white outline-none focus:border-emerald-500"/></label><label className="block text-sm text-gray-300">Email address<input value={email} readOnly className="mt-2 w-full bg-gray-950 border border-gray-800 rounded-lg px-3 py-2.5 text-gray-500"/></label><button disabled={busy} className="inline-flex items-center gap-2 bg-emerald-500 hover:bg-emerald-400 text-gray-950 font-semibold rounded-lg px-4 py-2.5 disabled:opacity-50"><Save className="w-4 h-4"/>Save profile</button></form>
    </section>
    <section className="bg-gray-900 border border-gray-800 rounded-2xl p-6"><div className="flex items-center gap-3 mb-4"><div className="w-10 h-10 rounded-xl bg-gray-800 grid place-items-center"><KeyRound className="w-5 h-5 text-emerald-400"/></div><div><h2 className="font-semibold text-white">AI provider key</h2><p className="text-xs text-gray-500">Use your own Groq API key for lead scoring and email generation.</p></div></div>
      <div className="flex items-center gap-2 text-xs mb-4"><span className={hasKey?'text-emerald-400':'text-gray-500'}>{hasKey?'Personal key connected':'No personal key saved'}</span><span className="text-gray-700">·</span><span className="text-gray-500">{serverKey?'Workspace fallback is available':'No server fallback configured'}</span></div>
      <div className="space-y-3"><input type="password" autoComplete="new-password" value={key} onChange={e=>setKey(e.target.value)} placeholder={hasKey?'Enter a new key to replace the saved key':'gsk_…'} className="w-full bg-gray-950 border border-gray-700 rounded-lg px-3 py-2.5 text-white outline-none focus:border-emerald-500"/><div className="flex flex-wrap gap-2"><button disabled={busy||!key.trim()} onClick={()=>saveKey(false)} className="bg-emerald-500 hover:bg-emerald-400 text-gray-950 font-semibold rounded-lg px-4 py-2.5 disabled:opacity-50">Save key</button>{hasKey&&<button disabled={busy} onClick={()=>saveKey(true)} className="inline-flex items-center gap-2 bg-gray-800 hover:bg-red-500/10 text-gray-300 hover:text-red-400 rounded-lg px-4 py-2.5 disabled:opacity-50"><Trash2 className="w-4 h-4"/>Remove key</button>}</div><p className="text-xs text-gray-500">Keys are encrypted before storage and never sent back to the browser. Your personal key takes priority over the server-configured key.</p></div>
    </section>
  </main>;
}
