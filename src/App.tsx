import React, { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import { LogIn, LogOut, ShieldCheck } from 'lucide-react';
import {
  auth,
  authFetch,
  logOut,
  setAdminPreviewContext,
  signInWithGoogle,
} from './lib/firebase.ts';
import type { AuthUser, WorkspaceContext } from './types/app.ts';
import { AdminDashboard } from './components/AdminDashboard.tsx';
import { OwnerDashboard, type OwnerTab } from './components/OwnerDashboard.tsx';
import { RenterDashboard, type RenterTab } from './components/RenterDashboard.tsx';
import { InviteRegisterPage } from './components/InviteRegisterPage.tsx';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton.tsx';

function getInviteTokenFromPath(): string | null {
  const match = window.location.pathname.match(/^\/invite\/([^/]+)/);
  return match ? decodeURIComponent(match[1]) : null;
}

export default function App() {
  const [inviteToken, setInviteToken] = useState<string | null>(() => getInviteTokenFromPath());
  const [fbUser, setFbUser] = useState<FirebaseUser | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [dbUser, setDbUser] = useState<AuthUser | null>(null);
  const [workspace, setWorkspace] = useState<WorkspaceContext | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Admin preview selector state (strictly verified on server for admin users only)
  const [previewRole, setPreviewRole] = useState<'admin' | 'owner' | 'renter'>('admin');
  const [previewPgId, setPreviewPgId] = useState<number | null>(null);
  const [previewRenterId, setPreviewRenterId] = useState<number | null>(null);

  const [ownerTab, setOwnerTab] = useState<OwnerTab>('counts');
  const [renterTab, setRenterTab] = useState<RenterTab>('today');

  useEffect(() => {
    const onPopState = () => setInviteToken(getInviteTokenFromPath());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFbUser(user);
      setAuthReady(true);
      if (!user) {
        setDbUser(null);
        setWorkspace(null);
      }
    });
    return unsub;
  }, []);

  const loadSessionProfile = useCallback(async () => {
    if (!fbUser) return;
    setProfileLoading(true);
    setAuthError(null);
    try {
      const res = await authFetch('/api/me');
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not load session.');
      setDbUser(json.user);
      setWorkspace(json.workspace);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in session failed.');
    } finally {
      setProfileLoading(false);
    }
  }, [fbUser]);

  useEffect(() => {
    if (fbUser && !inviteToken) {
      loadSessionProfile();
    }
  }, [fbUser, inviteToken, loadSessionProfile]);

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Google sign-in cancelled.';
      setAuthError(message);
    }
  };

  const handleSignOut = async () => {
    setAdminPreviewContext(null, null, null);
    setPreviewRole('admin');
    setPreviewPgId(null);
    setPreviewRenterId(null);
    await logOut();
  };

  const applyAdminPreview = async (
    nextRole: 'admin' | 'owner' | 'renter',
    nextPgId: number | null = previewPgId,
    nextRenterId: number | null = previewRenterId,
  ) => {
    setPreviewRole(nextRole);
    setPreviewPgId(nextPgId);
    setPreviewRenterId(nextRenterId);
    setAdminPreviewContext(nextRole, nextPgId, nextRenterId);
    await loadSessionProfile();
  };

  const openInviteLink = (token: string) => {
    window.history.pushState({}, '', `/invite/${encodeURIComponent(token)}`);
    setInviteToken(token);
  };

  const exitInviteLink = () => {
    window.history.pushState({}, '', '/');
    setInviteToken(null);
  };

  const effectiveRole = workspace?.effectiveRole ?? dbUser?.role ?? null;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Strict 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 h-14 bg-white/95 backdrop-blur-md border-b border-slate-200">
        <div className="mx-auto flex h-full max-w-6xl items-center justify-between gap-8 px-4 sm:px-6">
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              exitInviteLink();
            }}
            className="text-lg font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            ThaliCount
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            {effectiveRole === 'owner' && !inviteToken && (
              <>
                <button
                  type="button"
                  onClick={() => setOwnerTab('counts')}
                  className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    ownerTab === 'counts' ? 'text-slate-900 font-semibold' : ''
                  }`}
                >
                  Counts
                </button>
                <button
                  type="button"
                  onClick={() => setOwnerTab('menu')}
                  className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    ownerTab === 'menu' ? 'text-slate-900 font-semibold' : ''
                  }`}
                >
                  Menu &amp; Cut-offs
                </button>
                <button
                  type="button"
                  onClick={() => setOwnerTab('renters')}
                  className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    ownerTab === 'renters' ? 'text-slate-900 font-semibold' : ''
                  }`}
                >
                  Renters
                </button>
              </>
            )}
            {effectiveRole === 'renter' && !inviteToken && (
              <>
                <button
                  type="button"
                  onClick={() => setRenterTab('today')}
                  className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    renterTab === 'today' ? 'text-slate-900 font-semibold' : ''
                  }`}
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() => setRenterTab('monthly')}
                  className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    renterTab === 'monthly' ? 'text-slate-900 font-semibold' : ''
                  }`}
                >
                  Monthly
                </button>
                <button
                  type="button"
                  onClick={() => setRenterTab('away')}
                  className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    renterTab === 'away' ? 'text-slate-900 font-semibold' : ''
                  }`}
                >
                  Away Dates
                </button>
              </>
            )}
            {effectiveRole === 'admin' && !inviteToken && (
              <span className="text-slate-900 font-semibold whitespace-nowrap shrink-0">
                PG Properties
              </span>
            )}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton />
            {fbUser ? (
              <button
                type="button"
                onClick={handleSignOut}
                className="inline-flex items-center gap-1.5 min-h-[40px] rounded-lg bg-slate-900 px-3.5 text-xs font-semibold text-white hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign out
              </button>
            ) : (
              <button
                type="button"
                onClick={handleGoogleSignIn}
                className="inline-flex items-center gap-1.5 min-h-[40px] rounded-lg bg-emerald-600 px-3.5 text-xs font-semibold text-white hover:bg-emerald-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogIn className="h-3.5 w-3.5" />
                Sign in
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="mx-auto max-w-6xl px-4 sm:px-6 pt-6">
        {inviteToken ? (
          <InviteRegisterPage token={inviteToken} onBackToSignIn={exitInviteLink} />
        ) : !authReady || profileLoading ? (
          <div className="py-16 flex flex-col items-center justify-center gap-3">
            <div className="h-8 w-8 rounded-full border-2 border-emerald-600 border-t-transparent animate-spin" />
            <p className="text-sm text-slate-500">Loading your PG kitchen workspace...</p>
          </div>
        ) : !fbUser ? (
          /* Clean Mobile-First + Desktop Split Sign-In Landing */
          <div className="py-6 sm:py-12 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-7 space-y-5">
              <p className="text-xs font-semibold text-emerald-700">
                India PG Food Management · Asia/Kolkata (IST)
              </p>
              <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-slate-900 leading-[1.12]">
                Cook the right quantity every single meal.
              </h1>
              <p className="text-base text-slate-600 max-w-xl leading-relaxed">
                Renters opt out before cut-off times in two taps. PG owners get clean building-wise headcounts ready for WhatsApp—while keeping individual skips and away dates completely private.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={handleGoogleSignIn}
                  className="inline-flex items-center justify-center gap-2 min-h-[48px] rounded-xl bg-emerald-600 px-6 text-sm font-semibold text-white hover:bg-emerald-700 transition-colors cursor-pointer"
                >
                  <LogIn className="h-4 w-4" />
                  Sign in with Google
                </button>
                <button
                  type="button"
                  onClick={() => openInviteLink('saffron-koramangala-2026')}
                  className="inline-flex items-center justify-center min-h-[48px] rounded-xl border border-slate-200 bg-white px-5 text-sm font-semibold text-slate-800 hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  Try Renter Invite Form
                </button>
              </div>

              {authError && (
                <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 max-w-lg">
                  {authError}
                </div>
              )}
            </div>

            <div className="lg:col-span-5 rounded-2xl bg-white border border-slate-200 p-6 space-y-5">
              <div>
                <h2 className="text-base font-bold text-slate-900">Built for PG kitchens across India</h2>
                <p className="mt-1 text-xs text-slate-500">
                  Seeded with Saffron Residency PG (2 buildings, 10 renters, full 7-day Indian menu).
                </p>
              </div>

              <div className="divide-y divide-slate-100 text-sm">
                <div className="py-3">
                  <p className="font-semibold text-slate-900">Default IST Cut-offs</p>
                  <p className="mt-0.5 text-xs text-slate-600">
                    Breakfast 9 PM previous day · Lunch 8 AM · Dinner 2 PM · Enforced on the server.
                  </p>
                </div>
                <div className="py-3">
                  <p className="font-semibold text-slate-900">Clear Priority Order</p>
                  <p className="mt-0.5 text-xs text-slate-600">
                    Away dates → Single-day choice (overrides monthly) → Monthly opt-out → Default opted in.
                  </p>
                </div>
                <div className="py-3">
                  <p className="font-semibold text-slate-900">Privacy by Design</p>
                  <p className="mt-0.5 text-xs text-slate-600">
                    Owners see building-wise counts and away totals only—never who skipped a meal or who is away.
                  </p>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            {authError && (
              <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
                {authError}
              </div>
            )}

            {/* Admin Workspace Role Switcher Toolbar (Below Top Header — Never in <header>) */}
            {dbUser?.role === 'admin' && workspace?.previewOptions && (
              <div className="rounded-2xl bg-white border border-slate-200 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs text-slate-600">
                  <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" />
                  <span>
                    Signed in as Admin ({dbUser.email}) · Switch screen view:
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1">
                    {(['admin', 'owner', 'renter'] as const).map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => applyAdminPreview(r)}
                        className={`min-h-[36px] rounded-lg px-3 text-xs font-semibold capitalize cursor-pointer ${
                          previewRole === r
                            ? 'bg-white text-slate-900 shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {r}
                      </button>
                    ))}
                  </div>

                  {previewRole === 'owner' && workspace.previewOptions.pgs.length > 0 && (
                    <select
                      aria-label="Select PG to preview"
                      value={workspace.ownerPgId ?? workspace.previewOptions.pgs[0].id}
                      onChange={(e) => applyAdminPreview('owner', Number(e.target.value), previewRenterId)}
                      className="min-h-[38px] rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-800"
                    >
                      {workspace.previewOptions.pgs.map((pg) => (
                        <option key={pg.id} value={pg.id}>
                          {pg.name}
                        </option>
                      ))}
                    </select>
                  )}

                  {previewRole === 'renter' && workspace.previewOptions.renters.length > 0 && (
                    <select
                      aria-label="Select renter to preview"
                      value={workspace.renterId ?? workspace.previewOptions.renters[0].id}
                      onChange={(e) => applyAdminPreview('renter', previewPgId, Number(e.target.value))}
                      className="min-h-[38px] rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-800"
                    >
                      {workspace.previewOptions.renters.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name} ({r.roomNumber})
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              </div>
            )}

            {/* Active Role Dashboard */}
            {effectiveRole === 'admin' && (
              <AdminDashboard
                onOpenOwnerPreview={(pgId) => {
                  setOwnerTab('counts');
                  applyAdminPreview('owner', pgId, previewRenterId);
                }}
              />
            )}

            {effectiveRole === 'owner' && (
              <OwnerDashboard
                activeTab={ownerTab}
                onTabChange={setOwnerTab}
                onOpenInvitePreview={openInviteLink}
              />
            )}

            {effectiveRole === 'renter' && (
              <RenterDashboard activeTab={renterTab} onTabChange={setRenterTab} />
            )}
          </div>
        )}
      </main>

      <OfflineIndicator />
    </div>
  );
}
