import React, { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import { KeyRound, LogOut, ShieldCheck } from 'lucide-react';
import {
  auth,
  authFetch,
  getLocalSessionToken,
  getStoredLoginPortal,
  logOut,
  setAdminPreviewContext,
  setLocalSessionToken,
  setStoredLoginPortal,
  signInWithGoogle,
} from './lib/firebase.ts';
import type { DietPreference } from './lib/mealRules.ts';
import type { AuthUser, LoginPortal, WorkspaceContext } from './types/app.ts';
import { AdminDashboard } from './components/AdminDashboard.tsx';
import { OwnerDashboard, type OwnerTab } from './components/OwnerDashboard.tsx';
import { RenterDashboard, type RenterTab } from './components/RenterDashboard.tsx';
import { InviteRegisterPage } from './components/InviteRegisterPage.tsx';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton.tsx';
import { AuthPortalPanel } from './components/AuthPortalPanel.tsx';
import { AccountModal } from './components/AccountModal.tsx';
import { IstLiveClockPill, ThaliLogo } from './components/ThaliBrand.tsx';

function getInviteTokenFromPath(): string | null {
  const match = window.location.pathname.match(/^\/invite\/([^/]+)/);
  return match ? decodeURIComponent(match[1]) : null;
}

export default function App() {
  const [inviteToken, setInviteToken] = useState<string | null>(() => getInviteTokenFromPath());
  const [fbUser, setFbUser] = useState<FirebaseUser | null>(null);
  const [hasLocalToken, setHasLocalToken] = useState<boolean>(() => Boolean(getLocalSessionToken()));
  const [authReady, setAuthReady] = useState(false);
  const [activePortal, setActivePortal] = useState<LoginPortal>(() => getStoredLoginPortal());

  const [dbUser, setDbUser] = useState<AuthUser | null>(null);
  const [workspace, setWorkspace] = useState<WorkspaceContext | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [showAccountModal, setShowAccountModal] = useState(false);

  // Admin preview selector state (strictly verified on server for admin users only)
  const [previewRole, setPreviewRole] = useState<'admin' | 'owner' | 'renter'>('admin');
  const [previewPgId, setPreviewPgId] = useState<number | null>(null);
  const [previewRenterId, setPreviewRenterId] = useState<number | null>(null);

  const [ownerTab, setOwnerTab] = useState<OwnerTab>('counts');
  const [renterTab, setRenterTab] = useState<RenterTab>('today');

  const isAuthenticated = Boolean(fbUser || hasLocalToken);

  useEffect(() => {
    const onPopState = () => setInviteToken(getInviteTokenFromPath());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFbUser(user);
      setAuthReady(true);
      if (!user && !getLocalSessionToken()) {
        setDbUser(null);
        setWorkspace(null);
      }
    });
    return unsub;
  }, []);

  const loadSessionProfile = useCallback(async () => {
    if (!fbUser && !getLocalSessionToken()) return;
    setProfileLoading(true);
    setAuthError(null);
    try {
      const res = await authFetch('/api/me');
      const json = await res.json();
      if (!res.ok) {
        if (res.status === 401 || res.status === 403) {
          await logOut();
          setHasLocalToken(false);
          setDbUser(null);
          setWorkspace(null);
        }
        throw new Error(json.error || 'Could not load session.');
      }
      setDbUser(json.user);
      setWorkspace(json.workspace);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in session failed.');
    } finally {
      setProfileLoading(false);
    }
  }, [fbUser]);

  useEffect(() => {
    if ((fbUser || hasLocalToken) && !inviteToken) {
      loadSessionProfile();
    }
  }, [fbUser, hasLocalToken, inviteToken, loadSessionProfile]);

  const handleGoogleSignIn = async (portal: LoginPortal) => {
    setAuthError(null);
    setStoredLoginPortal(portal);
    setActivePortal(portal);
    try {
      setLocalSessionToken(null);
      setHasLocalToken(false);
      await signInWithGoogle();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Google sign-in cancelled.';
      setAuthError(message);
    }
  };

  const handlePasswordLogin = async (params: {
    email: string;
    password: string;
    portal: LoginPortal;
  }) => {
    setAuthError(null);
    setStoredLoginPortal(params.portal);
    setActivePortal(params.portal);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'Invalid email or password.');
      }
      setLocalSessionToken(json.token);
      setHasLocalToken(true);
      setDbUser(json.user);
      setWorkspace(json.workspace);
      setPreviewRole(json.workspace?.effectiveRole ?? 'admin');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in failed.');
    }
  };

  const handleRegisterUser = async (params: {
    name: string;
    email: string;
    phone: string;
    password: string;
    inviteToken?: string;
    buildingId?: number;
    roomNumber?: string;
    dietPreference?: DietPreference;
  }): Promise<string | null> => {
    setAuthError(null);
    setStoredLoginPortal('user');
    setActivePortal('user');
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'Could not create account.');
      }
      setLocalSessionToken(json.token);
      setHasLocalToken(true);
      setDbUser(json.user);
      setWorkspace(json.workspace);
      return json.message ?? 'Account created.';
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Registration failed.');
      return null;
    }
  };

  const handleSignOut = async () => {
    setAdminPreviewContext(null, null, null);
    setPreviewRole('admin');
    setPreviewPgId(null);
    setPreviewRenterId(null);
    setHasLocalToken(false);
    setDbUser(null);
    setWorkspace(null);
    setShowAccountModal(false);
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
    <div className="min-h-screen bg-slate-50 bg-editorial-mesh text-slate-900">
      {/* Strict 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 h-14 bg-white/95 backdrop-blur-md border-b border-slate-200/90">
        <div className="mx-auto flex h-full max-w-6xl items-center justify-between gap-4 sm:gap-8 px-4 sm:px-6">
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              exitInviteLink();
            }}
            className="inline-flex items-center gap-2.5 text-lg font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            <ThaliLogo size={30} />
            <span>ThaliCount</span>
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            {effectiveRole === 'owner' && isAuthenticated && !inviteToken && (
              <>
                <button
                  type="button"
                  onClick={() => setOwnerTab('counts')}
                  className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    ownerTab === 'counts' ? 'text-slate-900 font-semibold' : ''
                  }`}
                >
                  Counts &amp; Forecast
                </button>
                <button
                  type="button"
                  onClick={() => setOwnerTab('menu')}
                  className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    ownerTab === 'menu' ? 'text-slate-900 font-semibold' : ''
                  }`}
                >
                  Menu, Notices &amp; Cut-offs
                </button>
                <button
                  type="button"
                  onClick={() => setOwnerTab('renters')}
                  className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    ownerTab === 'renters' ? 'text-slate-900 font-semibold' : ''
                  }`}
                >
                  Renters &amp; Buildings
                </button>
              </>
            )}
            {effectiveRole === 'renter' && isAuthenticated && !inviteToken && (
              <>
                <button
                  type="button"
                  onClick={() => setRenterTab('today')}
                  className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    renterTab === 'today' ? 'text-slate-900 font-semibold' : ''
                  }`}
                >
                  Today &amp; Menu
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
            {effectiveRole === 'admin' && isAuthenticated && !inviteToken && (
              <span className="text-slate-900 font-semibold whitespace-nowrap shrink-0">
                Admin Control Center
              </span>
            )}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <IstLiveClockPill />
            <PWAInstallButton />
            {isAuthenticated && dbUser ? (
              <>
                <button
                  type="button"
                  onClick={() => setShowAccountModal(true)}
                  className="hidden sm:inline-flex items-center gap-1.5 min-h-[38px] rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  title="Account & Password Security"
                >
                  <KeyRound className="h-3.5 w-3.5 text-emerald-600" />
                  <span>{dbUser.name.split(' ')[0]}</span>
                </button>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="inline-flex items-center gap-1.5 min-h-[38px] rounded-lg bg-slate-900 px-3.5 text-xs font-semibold text-white hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Sign out
                </button>
              </>
            ) : (
              !inviteToken && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setActivePortal('user')}
                    className={`min-h-[38px] rounded-lg px-3 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      activePortal === 'user'
                        ? 'bg-emerald-600 text-white'
                        : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    User Login
                  </button>
                  <button
                    type="button"
                    onClick={() => setActivePortal('admin')}
                    className={`min-h-[38px] rounded-lg px-3 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      activePortal === 'admin'
                        ? 'bg-indigo-600 text-white'
                        : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    Admin Login
                  </button>
                </div>
              )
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
        ) : !isAuthenticated ? (
          <AuthPortalPanel
            activePortal={activePortal}
            onPortalChange={(portal) => {
              setActivePortal(portal);
              setStoredLoginPortal(portal);
            }}
            onGoogleLogin={handleGoogleSignIn}
            onPasswordLogin={handlePasswordLogin}
            onRegisterUser={handleRegisterUser}
            onOpenInviteLink={openInviteLink}
            authError={authError}
            clearError={() => setAuthError(null)}
          />
        ) : (
          <div className="space-y-5">
            {authError && (
              <div
                role="alert"
                className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
              >
                {authError}
              </div>
            )}

            {/* Admin Workspace Role Switcher Toolbar (Below Top Header — Never in <header>) */}
            {dbUser?.role === 'admin' && workspace?.previewOptions && (
              <div className="rounded-2xl bg-white border border-slate-200 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
                <div className="flex items-center gap-2 text-xs text-slate-600">
                  <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" />
                  <span>
                    Signed in as Admin ({dbUser.email}) · Switch workspace view:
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
                      onChange={(e) =>
                        applyAdminPreview('owner', Number(e.target.value), previewRenterId)
                      }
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
                      onChange={(e) =>
                        applyAdminPreview('renter', previewPgId, Number(e.target.value))
                      }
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

      {showAccountModal && dbUser && (
        <AccountModal
          user={dbUser}
          onClose={() => setShowAccountModal(false)}
          onPasswordUpdated={() => loadSessionProfile()}
        />
      )}

      <OfflineIndicator />
    </div>
  );
}
