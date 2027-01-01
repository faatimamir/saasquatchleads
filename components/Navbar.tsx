'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Search, LayoutDashboard, Zap, Settings, LogIn, UserPlus, LogOut } from 'lucide-react';

type User = { id: string; name: string; email: string };

export default function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    fetch('/api/auth/session').then(r => r.json()).then(d => {
      if (active) setUser(d.user || null);
    }).catch(() => {}).finally(() => { if (active) setReady(true); });
    return () => { active = false; };
  }, [pathname]);

  async function signOut() {
    await fetch('/api/auth/logout', { method: 'POST' });
    setUser(null);
    router.push('/');
    router.refresh();
  }

  const linkClass = (active: boolean) => `flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${active ? 'bg-gray-800 text-white' : 'text-gray-400 hover:text-white hover:bg-gray-800/50'}`;

  return (
    <nav className="border-b border-gray-800 bg-gray-950/90 backdrop-blur-sm sticky top-0 z-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between min-h-16 gap-3">
          <Link href="/" className="flex items-center gap-2 shrink-0">
            <div className="w-8 h-8 bg-emerald-500 rounded-lg flex items-center justify-center"><Zap className="w-4 h-4 text-white" /></div>
            <span className="text-white font-bold text-lg tracking-tight">SaaSQuatch<span className="text-emerald-400">Leads</span></span>
          </Link>
          <div className="flex items-center gap-1 flex-wrap justify-end">
            <Link href="/" className={linkClass(pathname === '/')}><Search className="w-4 h-4" /><span className="hidden sm:inline">Discover</span></Link>
            {user ? <>
              <Link href="/dashboard" className={linkClass(pathname.startsWith('/dashboard'))}><LayoutDashboard className="w-4 h-4" /><span className="hidden sm:inline">Workspace</span></Link>
              <Link href="/settings" className={linkClass(pathname === '/settings')}><Settings className="w-4 h-4" /><span className="hidden sm:inline">Settings</span></Link>
              <span className="hidden lg:block text-xs text-gray-500 px-2 max-w-32 truncate">{user.name}</span>
              <button onClick={signOut} className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-gray-400 hover:text-red-400 hover:bg-gray-800/50"><LogOut className="w-4 h-4"/><span className="hidden sm:inline">Sign out</span></button>
            </> : ready ? <>
              <Link href="/login" className={linkClass(pathname === '/login')}><LogIn className="w-4 h-4"/>Sign in</Link>
              <Link href="/signup" className="flex items-center gap-2 px-3 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-gray-950 text-sm font-semibold"><UserPlus className="w-4 h-4"/>Create account</Link>
            </> : null}
          </div>
        </div>
      </div>
    </nav>
  );
}
