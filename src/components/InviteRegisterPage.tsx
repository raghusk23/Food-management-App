import React, { useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2 } from 'lucide-react';
import { DIET_LABELS, DIET_PREFERENCES, type DietPreference } from '../lib/mealRules.ts';

interface InviteDetails {
  pgName: string;
  city: string;
  buildings: Array<{ id: number; name: string }>;
}

interface InviteRegisterPageProps {
  token: string;
  onBackToSignIn: () => void;
}

export const InviteRegisterPage: React.FC<InviteRegisterPageProps> = ({
  token,
  onBackToSignIn,
}) => {
  const [details, setDetails] = useState<InviteDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submittedMsg, setSubmittedMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [form, setForm] = useState({
    name: '',
    phone: '',
    email: '',
    buildingId: 0,
    roomNumber: '',
    dietPreference: 'veg' as DietPreference,
    password: '',
  });

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/invites/${encodeURIComponent(token)}`);
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || 'Invite link not found.');
        if (active) {
          setDetails(json);
          setForm((prev) => ({
            ...prev,
            buildingId: json.buildings?.[0]?.id ?? 0,
          }));
        }
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Invalid invite link.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [token]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const payload = {
        ...form,
        password: form.password.trim() ? form.password.trim() : undefined,
      };
      const res = await fetch(`/api/invites/${encodeURIComponent(token)}/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Registration could not be submitted.');
      setSubmittedMsg(json.message || 'Registration submitted for owner approval.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-lg py-6 sm:py-12">
      <button
        type="button"
        onClick={onBackToSignIn}
        className="mb-4 inline-flex items-center gap-1.5 min-h-[40px] text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to ThaliCount
      </button>

      <div className="rounded-2xl bg-white border border-slate-200 p-6 sm:p-8 shadow-sm">
        {loading ? (
          <div className="space-y-3">
            <div className="h-6 w-48 rounded-lg bg-slate-100 animate-pulse" />
            <div className="h-4 w-64 rounded-lg bg-slate-100 animate-pulse" />
            <div className="h-40 rounded-xl bg-slate-100 animate-pulse" />
          </div>
        ) : !details ? (
          <div className="text-center py-6">
            <h1 className="text-xl font-bold text-slate-900">Invite link unavailable</h1>
            <p className="mt-2 text-sm text-slate-600">
              {error || 'Please request a fresh link from your PG owner.'}
            </p>
          </div>
        ) : submittedMsg ? (
          <div className="text-center py-6 space-y-3">
            <CheckCircle2 className="h-10 w-10 text-emerald-600 mx-auto" />
            <h1 className="text-xl font-bold text-slate-900">Registration Submitted</h1>
            <p className="text-sm text-slate-600">{submittedMsg}</p>
            <p className="text-xs text-slate-500">
              Once approved by {details.pgName}, sign in via User Login with Google or your password using{' '}
              <strong>{form.email}</strong>.
            </p>
            <button
              type="button"
              onClick={onBackToSignIn}
              className="mt-3 inline-flex items-center justify-center min-h-[44px] rounded-xl bg-slate-900 px-5 text-sm font-semibold text-white hover:bg-slate-800 cursor-pointer"
            >
              Go to User Login
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <p className="text-xs font-semibold text-emerald-700">Renter Registration</p>
              <h1 className="mt-1 text-2xl font-bold text-slate-900">{details.pgName}</h1>
              <p className="mt-1 text-xs text-slate-500">
                {details.city} · Your meal skips and away dates remain completely private.
              </p>
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
              >
                {error}
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name</label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="Your full name"
                className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Phone Number</label>
              <input
                type="tel"
                required
                value={form.phone}
                onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                placeholder="+91 98765 43210"
                className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 text-sm"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Building</label>
                <select
                  required
                  value={form.buildingId}
                  onChange={(e) => setForm((f) => ({ ...f, buildingId: Number(e.target.value) }))}
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-sm"
                >
                  {details.buildings.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Room Number</label>
                <input
                  type="text"
                  required
                  value={form.roomNumber}
                  onChange={(e) => setForm((f) => ({ ...f, roomNumber: e.target.value }))}
                  placeholder="e.g., A-204"
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Dietary Preference
              </label>
              <select
                value={form.dietPreference}
                onChange={(e) =>
                  setForm((f) => ({ ...f, dietPreference: e.target.value as DietPreference }))
                }
                className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-sm"
              >
                {DIET_PREFERENCES.map((d) => (
                  <option key={d} value={d}>
                    {DIET_LABELS[d]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Email (used for Sign In)
              </label>
              <input
                type="email"
                required
                value={form.email}
                onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                placeholder="you@example.com"
                className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Password (optional — or use Google Sign-In)
              </label>
              <input
                type="password"
                minLength={6}
                value={form.password}
                onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
                placeholder="Min 6 characters if signing in with password"
                className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[46px] rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
            >
              {submitting ? 'Submitting...' : 'Submit for Owner Approval'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
