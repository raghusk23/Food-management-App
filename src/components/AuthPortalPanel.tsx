import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  ShieldCheck,
  Sparkles,
  User,
  UserCheck,
  UtensilsCrossed,
} from 'lucide-react';
import { DIET_LABELS, DIET_PREFERENCES, type DietPreference } from '../lib/mealRules.ts';
import type { LoginPortal } from '../types/app.ts';
import { GoogleGIcon } from './ThaliBrand.tsx';

interface AuthPortalPanelProps {
  activePortal: LoginPortal;
  onPortalChange: (portal: LoginPortal) => void;
  onGoogleLogin: (portal: LoginPortal) => Promise<void>;
  onPasswordLogin: (params: {
    email: string;
    password: string;
    portal: LoginPortal;
  }) => Promise<void>;
  onRegisterUser: (params: {
    name: string;
    email: string;
    phone: string;
    password: string;
    inviteToken?: string;
    buildingId?: number;
    roomNumber?: string;
    dietPreference?: DietPreference;
  }) => Promise<string | null>;
  onOpenInviteLink: (token: string) => void;
  authError: string | null;
  clearError: () => void;
}

interface InvitePreview {
  pgName: string;
  city: string;
  buildings: Array<{ id: number; name: string }>;
}

export const AuthPortalPanel: React.FC<AuthPortalPanelProps> = ({
  activePortal,
  onPortalChange,
  onGoogleLogin,
  onPasswordLogin,
  onRegisterUser,
  onOpenInviteLink,
  authError,
  clearError,
}) => {
  const [userMode, setUserMode] = useState<'signin' | 'register'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [showDemoBox, setShowDemoBox] = useState(false);

  // Registration state
  const [regForm, setRegForm] = useState({
    name: '',
    phone: '',
    email: '',
    password: '',
    inviteToken: '',
    buildingId: 0,
    roomNumber: '',
    dietPreference: 'veg' as DietPreference,
  });
  const [inviteDetails, setInviteDetails] = useState<InvitePreview | null>(null);
  const [inviteLookupError, setInviteLookupError] = useState<string | null>(null);
  const [registerSuccess, setRegisterSuccess] = useState<string | null>(null);

  useEffect(() => {
    clearError();
    setShowPassword(false);
    setPassword('');
    if (activePortal === 'admin') {
      setUserMode('signin');
    }
  }, [activePortal, clearError]);

  const handleLookupInvite = async (tokenInput?: string) => {
    const token = (tokenInput ?? regForm.inviteToken).trim();
    if (!token) {
      setInviteDetails(null);
      setInviteLookupError(null);
      return;
    }
    setInviteLookupError(null);
    try {
      const res = await fetch(`/api/invites/${encodeURIComponent(token)}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Invite code not found.');
      setInviteDetails(json);
      setRegForm((prev) => ({
        ...prev,
        inviteToken: token,
        buildingId: json.buildings?.[0]?.id ?? 0,
      }));
    } catch (err) {
      setInviteDetails(null);
      setInviteLookupError(err instanceof Error ? err.message : 'Invalid invite code.');
    }
  };

  const handleCredentialSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await onPasswordLogin({ email, password, portal: activePortal });
    } finally {
      setBusy(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setRegisterSuccess(null);
    try {
      const msg = await onRegisterUser({
        name: regForm.name,
        email: regForm.email,
        phone: regForm.phone,
        password: regForm.password,
        inviteToken: regForm.inviteToken.trim() || undefined,
        buildingId: regForm.buildingId || undefined,
        roomNumber: regForm.roomNumber.trim() || undefined,
        dietPreference: regForm.dietPreference,
      });
      if (msg) setRegisterSuccess(msg);
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleClick = async () => {
    setBusy(true);
    try {
      await onGoogleLogin(activePortal);
    } finally {
      setBusy(false);
    }
  };

  const fillDemo = (demoEmail: string, demoPassword: string) => {
    clearError();
    setEmail(demoEmail);
    setPassword(demoPassword);
  };

  const isAdminPortal = activePortal === 'admin';

  return (
    <div className="py-4 sm:py-10 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
      {/* Left: Editorial Hero & World-Class System Overview */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35 }}
        className="lg:col-span-6 space-y-6 lg:pt-4"
      >
        <div className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50/90 px-3.5 py-1.5 text-xs font-semibold text-emerald-800">
          <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
          <span>India PG Food Intelligence · Asia/Kolkata (IST)</span>
        </div>

        <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-slate-900 leading-[1.1]">
          Cook the right quantity every single meal.
        </h1>

        <p className="text-base text-slate-600 max-w-xl leading-relaxed">
          Renters opt out before IST cut-off times in two taps. PG owners get accurate building-wise headcounts, dietary splits, 7-day forecasts, and WhatsApp summaries—while keeping individual skips private.
        </p>

        {/* Priority & Feature Showcase Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-1">
          <div className="rounded-2xl bg-white border border-slate-200/90 p-4 shadow-xs">
            <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">
              Strict Priority Order
            </p>
            <ol className="mt-2 space-y-1 text-xs text-slate-600">
              <li><strong className="text-slate-900">1. Away Dates</strong> — pauses all meals</li>
              <li><strong className="text-slate-900">2. Single-Day</strong> — overrides monthly</li>
              <li><strong className="text-slate-900">3. Monthly Opt-Out</strong> — repeatable</li>
              <li><strong className="text-slate-900">4. Default</strong> — opted in automatically</li>
            </ol>
          </div>

          <div className="rounded-2xl bg-white border border-slate-200/90 p-4 shadow-xs">
            <p className="text-xs font-bold uppercase tracking-wider text-amber-700">
              IST Cut-offs &amp; Privacy
            </p>
            <ul className="mt-2 space-y-1 text-xs text-slate-600">
              <li>Breakfast: <strong className="font-mono text-slate-900">9:00 PM</strong> prev day</li>
              <li>Lunch: <strong className="font-mono text-slate-900">8:00 AM</strong> same day</li>
              <li>Dinner: <strong className="font-mono text-slate-900">2:00 PM</strong> same day</li>
              <li className="text-emerald-700 font-medium pt-0.5">Individual skips hidden from owners</li>
            </ul>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="button"
            onClick={() => onOpenInviteLink('saffron-koramangala-2026')}
            className="inline-flex items-center gap-2 min-h-[44px] rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-800 hover:bg-slate-50 shadow-xs transition-colors cursor-pointer"
          >
            <Building2 className="h-4 w-4 text-emerald-600" />
            <span>Open Public Renter Invite Form</span>
            <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
          </button>
          <span className="text-xs text-slate-500">
            Installable PWA · Offline cached · Real-time IST sync
          </span>
        </div>
      </motion.div>

      {/* Right: Unified Dual-Portal Access Panel (User Login + Admin Login) */}
      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, delay: 0.05 }}
        className="lg:col-span-6"
      >
        <section
          aria-label="Sign in panel"
          className={`rounded-3xl bg-white border shadow-xl overflow-hidden transition-colors ${
            isAdminPortal ? 'border-indigo-200/90 ring-1 ring-indigo-100' : 'border-slate-200'
          }`}
        >
          {/* Portal Switcher Header */}
          <div
            className={`p-3 border-b transition-colors ${
              isAdminPortal
                ? 'border-indigo-100 bg-indigo-50/70'
                : 'border-emerald-100 bg-emerald-50/50'
            }`}
          >
            <div
              role="tablist"
              aria-label="Choose login portal"
              className="grid grid-cols-2 gap-1.5 rounded-2xl bg-white/80 p-1 border border-slate-200/70"
            >
              <button
                type="button"
                role="tab"
                aria-selected={!isAdminPortal}
                onClick={() => onPortalChange('user')}
                className={`flex items-center justify-center gap-2 min-h-[46px] rounded-xl px-3 text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                  !isAdminPortal
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                }`}
              >
                <User className="h-4 w-4" />
                <span>User Login</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={isAdminPortal}
                onClick={() => onPortalChange('admin')}
                className={`flex items-center justify-center gap-2 min-h-[46px] rounded-xl px-3 text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                  isAdminPortal
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                }`}
              >
                <ShieldCheck className="h-4 w-4" />
                <span>Admin Login</span>
              </button>
            </div>
          </div>

          <div className="p-6 sm:p-7 space-y-5 text-slate-900">
            {/* Portal Context Banner */}
            <div>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold border ${
                  isAdminPortal
                    ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                    : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                }`}
              >
                {isAdminPortal ? (
                  <>
                    <Lock className="h-3 w-3" />
                    Admin Control Center
                  </>
                ) : (
                  <>
                    <UtensilsCrossed className="h-3 w-3" />
                    Renters &amp; PG Owners
                  </>
                )}
              </span>

              <h2 className="mt-2.5 text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
                {isAdminPortal
                  ? 'Sign in as PG Network Admin'
                  : userMode === 'register'
                    ? 'Create your Renter account'
                    : 'Sign in to your PG kitchen'}
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                {isAdminPortal
                  ? 'Manage PG properties, provision owner logins, and audit network activity.'
                  : 'Use your Google account or email & password to access your meal dashboard.'}
              </p>
            </div>

            {authError && (
              <div
                role="alert"
                className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs sm:text-sm text-rose-800"
              >
                {authError}
              </div>
            )}

            {registerSuccess && (
              <div
                role="status"
                className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs sm:text-sm text-emerald-800 flex items-start gap-2"
              >
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>{registerSuccess}</span>
              </div>
            )}

            {/* User Sign-In / Register Toggle */}
            {!isAdminPortal && (
              <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => {
                    clearError();
                    setUserMode('signin');
                  }}
                  className={`flex-1 min-h-[38px] rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    userMode === 'signin'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    clearError();
                    setUserMode('register');
                  }}
                  className={`flex-1 min-h-[38px] rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    userMode === 'register'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  New Renter Sign Up
                </button>
              </div>
            )}

            <AnimatePresence mode="wait">
              {isAdminPortal || userMode === 'signin' ? (
                <motion.div
                  key={`signin-${activePortal}`}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.18 }}
                  className="space-y-4"
                >
                  {/* Google Sign-In Button (Present on BOTH User & Admin Portals) */}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleGoogleClick}
                    className={`w-full inline-flex items-center justify-center gap-3 min-h-[48px] rounded-xl border bg-white px-4 text-sm font-semibold text-slate-800 shadow-xs transition cursor-pointer disabled:opacity-60 ${
                      isAdminPortal
                        ? 'border-indigo-200 hover:bg-indigo-50/60'
                        : 'border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <GoogleGIcon className="h-5 w-5" />
                    <span>
                      {isAdminPortal ? 'Admin Sign in with Google' : 'Continue with Google'}
                    </span>
                  </button>

                  {/* Divider */}
                  <div className="relative flex items-center py-0.5">
                    <div className="flex-grow border-t border-slate-200" />
                    <span className="mx-3 shrink-0 text-[11px] font-medium uppercase tracking-wider text-slate-400">
                      or email &amp; password
                    </span>
                    <div className="flex-grow border-t border-slate-200" />
                  </div>

                  {/* Email & Password Form */}
                  <form onSubmit={handleCredentialSubmit} className="space-y-3.5">
                    <div>
                      <label
                        htmlFor={`login-email-${activePortal}`}
                        className="block text-xs font-semibold text-slate-700 mb-1.5"
                      >
                        {isAdminPortal ? 'Admin Email' : 'Email Address'}
                      </label>
                      <input
                        id={`login-email-${activePortal}`}
                        type="email"
                        required
                        autoComplete="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder={
                          isAdminPortal ? 'admin@thalicount.in' : 'you@example.in'
                        }
                        className={`w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 ${
                          isAdminPortal ? 'focus:ring-indigo-500' : 'focus:ring-emerald-500'
                        }`}
                      />
                    </div>

                    <div>
                      <label
                        htmlFor={`login-password-${activePortal}`}
                        className="block text-xs font-semibold text-slate-700 mb-1.5"
                      >
                        Password
                      </label>
                      <div className="relative">
                        <input
                          id={`login-password-${activePortal}`}
                          type={showPassword ? 'text' : 'password'}
                          required
                          autoComplete="current-password"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="Enter your password"
                          className={`w-full min-h-[44px] rounded-xl border border-slate-200 bg-white pl-3.5 pr-11 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 ${
                            isAdminPortal ? 'focus:ring-indigo-500' : 'focus:ring-emerald-500'
                          }`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((v) => !v)}
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                          className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-800 cursor-pointer"
                        >
                          {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={busy}
                      className={`w-full inline-flex items-center justify-center gap-2 min-h-[48px] rounded-xl px-4 text-sm font-semibold text-white shadow-xs transition cursor-pointer disabled:opacity-60 ${
                        isAdminPortal
                          ? 'bg-indigo-600 hover:bg-indigo-700'
                          : 'bg-emerald-600 hover:bg-emerald-700'
                      }`}
                    >
                      <KeyRound className="h-4 w-4" />
                      <span>
                        {busy
                          ? 'Verifying...'
                          : isAdminPortal
                            ? 'Sign in to Admin Console'
                            : 'Sign in to Workspace'}
                      </span>
                    </button>
                  </form>

                  {/* Demo Quick-Fill Helper */}
                  <div
                    className={`rounded-2xl border p-3.5 text-xs ${
                      isAdminPortal
                        ? 'border-indigo-100 bg-indigo-50/50 text-slate-700'
                        : 'border-slate-200/80 bg-slate-50 text-slate-600'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setShowDemoBox((v) => !v)}
                      className="w-full flex items-center justify-between font-semibold cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <UserCheck
                          className={`h-3.5 w-3.5 ${
                            isAdminPortal ? 'text-indigo-600' : 'text-emerald-600'
                          }`}
                        />
                        Quick Demo Credentials ({isAdminPortal ? 'Admin' : 'Owner & Renter'})
                      </span>
                      <span className="text-[11px] opacity-75">
                        {showDemoBox ? 'Hide' : 'Show'}
                      </span>
                    </button>

                    {showDemoBox && (
                      <div className="mt-3 space-y-2 pt-2.5 border-t border-slate-200/80">
                        {isAdminPortal ? (
                          <div className="flex items-center justify-between gap-2">
                            <div>
                              <p className="font-semibold text-slate-900">Seeded Admin</p>
                              <p className="font-mono text-[11px] text-slate-600">
                                admin@thalicount.in · Admin@2026
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => fillDemo('admin@thalicount.in', 'Admin@2026')}
                              className="min-h-[34px] rounded-lg bg-indigo-600 px-3 text-[11px] font-semibold text-white hover:bg-indigo-700 cursor-pointer shrink-0"
                            >
                              Fill Admin
                            </button>
                          </div>
                        ) : (
                          <>
                            <div className="flex items-center justify-between gap-2">
                              <div>
                                <p className="font-semibold text-slate-800">PG Owner (Saffron PG)</p>
                                <p className="font-mono text-[11px] text-slate-500">
                                  owner@saffronpg.in · Owner@2026
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => fillDemo('owner@saffronpg.in', 'Owner@2026')}
                                className="min-h-[34px] rounded-lg bg-slate-800 px-3 text-[11px] font-semibold text-white hover:bg-slate-700 cursor-pointer shrink-0"
                              >
                                Fill Owner
                              </button>
                            </div>
                            <div className="flex items-center justify-between gap-2">
                              <div>
                                <p className="font-semibold text-slate-800">Renter (Arjun · A-101)</p>
                                <p className="font-mono text-[11px] text-slate-500">
                                  arjun.menon@example.in · Renter@2026
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => fillDemo('arjun.menon@example.in', 'Renter@2026')}
                                className="min-h-[34px] rounded-lg bg-emerald-600 px-3 text-[11px] font-semibold text-white hover:bg-emerald-700 cursor-pointer shrink-0"
                              >
                                Fill Renter
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </motion.div>
              ) : (
                <motion.form
                  key="register-user"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.18 }}
                  onSubmit={handleRegisterSubmit}
                  className="space-y-3"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Full Name
                      </label>
                      <input
                        type="text"
                        required
                        value={regForm.name}
                        onChange={(e) => setRegForm((f) => ({ ...f, name: e.target.value }))}
                        placeholder="Your full name"
                        className="w-full min-h-[42px] rounded-xl border border-slate-200 px-3 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Phone Number
                      </label>
                      <input
                        type="tel"
                        required
                        value={regForm.phone}
                        onChange={(e) => setRegForm((f) => ({ ...f, phone: e.target.value }))}
                        placeholder="+91 98765 43210"
                        className="w-full min-h-[42px] rounded-xl border border-slate-200 px-3 text-sm"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Email Address
                      </label>
                      <input
                        type="email"
                        required
                        value={regForm.email}
                        onChange={(e) => setRegForm((f) => ({ ...f, email: e.target.value }))}
                        placeholder="you@example.in"
                        className="w-full min-h-[42px] rounded-xl border border-slate-200 px-3 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Password (6+ chars)
                      </label>
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={regForm.password}
                        onChange={(e) => setRegForm((f) => ({ ...f, password: e.target.value }))}
                        placeholder="Create a password"
                        className="w-full min-h-[42px] rounded-xl border border-slate-200 px-3 text-sm"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Dietary Preference
                    </label>
                    <select
                      value={regForm.dietPreference}
                      onChange={(e) =>
                        setRegForm((f) => ({
                          ...f,
                          dietPreference: e.target.value as DietPreference,
                        }))
                      }
                      className="w-full min-h-[42px] rounded-xl border border-slate-200 bg-white px-3 text-sm"
                    >
                      {DIET_PREFERENCES.map((d) => (
                        <option key={d} value={d}>
                          {DIET_LABELS[d]}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-semibold text-slate-700">
                        PG Invite Code (optional)
                      </label>
                      <button
                        type="button"
                        onClick={() => handleLookupInvite('saffron-koramangala-2026')}
                        className="text-[11px] font-semibold text-emerald-700 hover:underline cursor-pointer"
                      >
                        Use Saffron PG demo code
                      </button>
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={regForm.inviteToken}
                        onChange={(e) => setRegForm((f) => ({ ...f, inviteToken: e.target.value }))}
                        placeholder="e.g. saffron-koramangala-2026"
                        className="flex-1 min-h-[40px] rounded-lg border border-slate-200 bg-white px-3 text-xs font-mono"
                      />
                      <button
                        type="button"
                        onClick={() => handleLookupInvite()}
                        className="min-h-[40px] rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
                      >
                        Verify
                      </button>
                    </div>
                    {inviteLookupError && (
                      <p className="text-[11px] text-rose-600">{inviteLookupError}</p>
                    )}
                    {inviteDetails && (
                      <div className="grid grid-cols-2 gap-2 pt-1">
                        <select
                          value={regForm.buildingId}
                          onChange={(e) =>
                            setRegForm((f) => ({ ...f, buildingId: Number(e.target.value) }))
                          }
                          className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                        >
                          {inviteDetails.buildings.map((b) => (
                            <option key={b.id} value={b.id}>
                              {b.name}
                            </option>
                          ))}
                        </select>
                        <input
                          type="text"
                          required={!!inviteDetails}
                          value={regForm.roomNumber}
                          onChange={(e) =>
                            setRegForm((f) => ({ ...f, roomNumber: e.target.value }))
                          }
                          placeholder="Room (e.g. A-204)"
                          className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                        />
                      </div>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full min-h-[46px] rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
                  >
                    {busy ? 'Creating Account...' : 'Create Renter Account'}
                  </button>
                </motion.form>
              )}
            </AnimatePresence>
          </div>
        </section>
      </motion.div>
    </div>
  );
};
