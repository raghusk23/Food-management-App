import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Archive,
  Building2,
  Check,
  ChefHat,
  Clock,
  Copy,
  Edit3,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { AdminAuditLogItem, AdminOverviewPayload, AdminPgItem } from '../types/app.ts';

interface AdminDashboardProps {
  onOpenOwnerPreview?: (pgId: number) => void;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({ onOpenOwnerPreview }) => {
  const [overview, setOverview] = useState<AdminOverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedId, setCopiedId] = useState<number | null>(null);

  const [showCreateForm, setShowCreateForm] = useState(false);
  const [editingPg, setEditingPg] = useState<AdminPgItem | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [formState, setFormState] = useState({
    name: '',
    city: 'Bengaluru',
    ownerName: '',
    ownerEmail: '',
    ownerPhone: '',
    ownerPassword: '',
  });

  const loadPgs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch('/api/admin/pgs');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load PGs.');
      setOverview(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load PGs.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPgs();
  }, [loadPgs]);

  const openCreate = () => {
    setEditingPg(null);
    setFormState({
      name: '',
      city: 'Bengaluru',
      ownerName: '',
      ownerEmail: '',
      ownerPhone: '',
      ownerPassword: '',
    });
    setShowCreateForm(true);
  };

  const openEdit = (pg: AdminPgItem) => {
    setShowCreateForm(false);
    setEditingPg(pg);
    setFormState({
      name: pg.name,
      city: pg.city,
      ownerName: pg.owner?.name ?? '',
      ownerEmail: pg.owner?.email ?? '',
      ownerPhone: pg.owner?.phone ?? '',
      ownerPassword: '',
    });
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await authFetch('/api/admin/pgs', {
        method: 'POST',
        body: JSON.stringify(formState),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not create PG.');
      setShowCreateForm(false);
      await loadPgs();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create PG.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPg) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await authFetch(`/api/admin/pgs/${editingPg.id}`, {
        method: 'PATCH',
        body: JSON.stringify(formState),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not update PG.');
      setEditingPg(null);
      await loadPgs();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update PG.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleArchiveToggle = async (pg: AdminPgItem) => {
    setError(null);
    try {
      const res = await authFetch(`/api/admin/pgs/${pg.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ archived: !pg.archivedAt }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not update PG archive state.');
      await loadPgs();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update PG.');
    }
  };

  const copyInviteUrl = async (pg: AdminPgItem) => {
    const url = `${window.location.origin}/invite/${pg.inviteToken}`;
    await navigator.clipboard.writeText(url);
    setCopiedId(pg.id);
    window.setTimeout(() => setCopiedId(null), 2000);
  };

  const pgs = overview?.pgs ?? [];
  const summary = overview?.summary;
  const auditLogs: AdminAuditLogItem[] = overview?.auditLogs ?? [];

  const visiblePgs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return pgs.filter((p) => {
      const matchArchive = showArchived ? !!p.archivedAt : !p.archivedAt;
      if (!matchArchive) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.city.toLowerCase().includes(q) ||
        (p.owner?.name ?? '').toLowerCase().includes(q) ||
        (p.owner?.email ?? '').toLowerCase().includes(q)
      );
    });
  }, [pgs, showArchived, searchQuery]);

  const activeCount = pgs.filter((p) => !p.archivedAt).length;
  const archivedCount = pgs.filter((p) => !!p.archivedAt).length;

  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>PG Network Administration</span>
          </div>
          <h1 className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            PG Properties &amp; Owners
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Onboard PGs, provision owner logins (Google &amp; password), monitor live meal volumes, and archive closed properties safely.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center justify-center gap-2 min-h-[44px] rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 shadow-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          Add PG &amp; Owner
        </button>
      </div>

      {/* Network Executive KPI Strip */}
      {summary && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="rounded-2xl bg-white border border-slate-200 p-4 shadow-xs">
            <p className="text-xs font-medium text-slate-500">Active PGs</p>
            <p className="mt-1 text-2xl font-extrabold font-mono tabular-nums text-slate-900">
              {summary.totalActivePgs}
            </p>
            <p className="mt-1 text-[11px] text-slate-500">
              {summary.totalActiveBuildings} active buildings
            </p>
          </div>
          <div className="rounded-2xl bg-white border border-slate-200 p-4 shadow-xs">
            <p className="text-xs font-medium text-slate-500">Approved Renters</p>
            <p className="mt-1 text-2xl font-extrabold font-mono tabular-nums text-slate-900">
              {summary.totalActiveRenters}
            </p>
            <p className="mt-1 text-[11px] text-amber-700 font-medium">
              {summary.totalPendingApprovals} pending approvals
            </p>
          </div>
          <div className="rounded-2xl bg-white border border-slate-200 p-4 shadow-xs">
            <p className="text-xs font-medium text-slate-500">Meals Today (IST)</p>
            <p className="mt-1 text-2xl font-extrabold font-mono tabular-nums text-emerald-700">
              {summary.totalMealsToday}
            </p>
            <p className="mt-1 text-[11px] text-slate-500">
              Across all active kitchens
            </p>
          </div>
          <div className="rounded-2xl bg-white border border-slate-200 p-4 shadow-xs">
            <p className="text-xs font-medium text-slate-500">Archived Records</p>
            <p className="mt-1 text-2xl font-extrabold font-mono tabular-nums text-slate-700">
              {summary.totalArchivedPgs}
            </p>
            <p className="mt-1 text-[11px] text-slate-500">
              Historical counts preserved
            </p>
          </div>
        </div>
      )}

      {/* Filter & Search Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1 w-fit">
          <button
            type="button"
            onClick={() => setShowArchived(false)}
            className={`min-h-[40px] rounded-lg px-4 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              !showArchived ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Active PGs ({activeCount})
          </button>
          <button
            type="button"
            onClick={() => setShowArchived(true)}
            className={`min-h-[40px] rounded-lg px-4 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              showArchived ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Archived ({archivedCount})
          </button>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search PG, city, or owner..."
            className="w-full min-h-[42px] rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
          />
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}

      {/* Create / Edit PG Form */}
      {(showCreateForm || editingPg) && (
        <form
          onSubmit={editingPg ? handleEditSubmit : handleCreateSubmit}
          className="rounded-2xl bg-white border border-slate-200 p-5 sm:p-6 space-y-4 shadow-sm"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-slate-900">
              {editingPg ? `Edit ${editingPg.name}` : 'Create New PG & Owner Login'}
            </h2>
            <button
              type="button"
              onClick={() => {
                setShowCreateForm(false);
                setEditingPg(null);
              }}
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              aria-label="Close form"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">PG Name</label>
              <input
                type="text"
                required
                value={formState.name}
                onChange={(e) => setFormState((s) => ({ ...s, name: e.target.value }))}
                placeholder="e.g., Green Leaf Residency PG"
                className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">City</label>
              <input
                type="text"
                required
                value={formState.city}
                onChange={(e) => setFormState((s) => ({ ...s, city: e.target.value }))}
                placeholder="e.g., Bengaluru"
                className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Owner Name</label>
              <input
                type="text"
                required
                value={formState.ownerName}
                onChange={(e) => setFormState((s) => ({ ...s, ownerName: e.target.value }))}
                placeholder="e.g., Rajesh Kamath"
                className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Owner Login Email</label>
              <input
                type="email"
                required
                value={formState.ownerEmail}
                onChange={(e) => setFormState((s) => ({ ...s, ownerEmail: e.target.value }))}
                placeholder="owner@pgname.in"
                className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Owner Phone</label>
              <input
                type="tel"
                required
                value={formState.ownerPhone}
                onChange={(e) => setFormState((s) => ({ ...s, ownerPhone: e.target.value }))}
                placeholder="+91 98450 00000"
                className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {editingPg ? 'Reset Owner Password (optional)' : 'Owner Password (optional)'}
              </label>
              <input
                type="password"
                minLength={6}
                value={formState.ownerPassword}
                onChange={(e) => setFormState((s) => ({ ...s, ownerPassword: e.target.value }))}
                placeholder="Min 6 chars (or Google Sign-In only)"
                className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
          </div>

          <p className="text-xs text-slate-500">
            The PG owner can sign in via the <strong>User Login</strong> panel using either Google Sign-In with this email or the password set above.
          </p>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => {
                setShowCreateForm(false);
                setEditingPg(null);
              }}
              className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[44px] rounded-xl bg-emerald-600 px-5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
            >
              {submitting ? 'Saving...' : editingPg ? 'Save Changes' : 'Create PG'}
            </button>
          </div>
        </form>
      )}

      {/* PG Cards Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[1, 2].map((n) => (
            <div key={n} className="h-52 rounded-2xl bg-white border border-slate-200 animate-pulse p-5" />
          ))}
        </div>
      ) : visiblePgs.length === 0 ? (
        <div className="rounded-2xl bg-white border border-slate-200 p-10 text-center">
          <p className="text-sm font-semibold text-slate-900">
            {searchQuery
              ? 'No PGs match your search'
              : showArchived
                ? 'No archived PGs'
                : 'No active PGs yet'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {showArchived
              ? 'Archived PGs remain preserved here so historical meal counts stay intact.'
              : 'Click "Add PG & Owner" above to onboard your first property.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {visiblePgs.map((pg) => (
            <article
              key={pg.id}
              className="rounded-2xl bg-white border border-slate-200 p-5 flex flex-col justify-between gap-4 shadow-xs"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-bold text-slate-900">{pg.name}</h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {pg.city} · 1 Main Kitchen · {pg.archivedAt ? 'Archived' : 'Active'}
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEdit(pg)}
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
                      aria-label={`Edit ${pg.name}`}
                    >
                      <Edit3 className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleArchiveToggle(pg)}
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
                      aria-label={pg.archivedAt ? `Restore ${pg.name}` : `Archive ${pg.name}`}
                      title={pg.archivedAt ? 'Restore PG' : 'Archive PG'}
                    >
                      {pg.archivedAt ? (
                        <RotateCcw className="h-4 w-4 text-emerald-600" />
                      ) : (
                        <Archive className="h-4 w-4 text-amber-600" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="mt-4 border-t border-slate-100 pt-3 space-y-1.5 text-xs text-slate-600">
                  <p>
                    <span className="font-semibold text-slate-800">Owner:</span>{' '}
                    {pg.owner ? `${pg.owner.name} · ${pg.owner.email}` : 'Unassigned'}
                  </p>
                  {pg.owner?.phone && (
                    <p>
                      <span className="font-semibold text-slate-800">Phone:</span> {pg.owner.phone}
                    </p>
                  )}
                  <div className="flex flex-wrap items-center gap-4 pt-1 text-slate-700 font-medium tabular-nums">
                    <span className="inline-flex items-center gap-1.5">
                      <Building2 className="h-3.5 w-3.5 text-slate-400" />
                      {pg.activeBuildings} buildings
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Users className="h-3.5 w-3.5 text-slate-400" />
                      {pg.activeRenters} active renters
                    </span>
                    {pg.pendingRenters > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 border border-amber-200">
                        {pg.pendingRenters} pending
                      </span>
                    )}
                  </div>
                </div>

                {/* Live Today's Meal Pulse */}
                {pg.todayMeals && !pg.archivedAt && (
                  <div className="mt-3 rounded-xl bg-slate-50 border border-slate-200/70 px-3 py-2.5 flex items-center justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
                      <ChefHat className="h-3.5 w-3.5 text-emerald-600" />
                      Today:
                    </span>
                    <div className="flex items-center gap-3 font-mono tabular-nums text-slate-800">
                      <span>B {pg.todayMeals.breakfast}</span>
                      <span>L {pg.todayMeals.lunch}</span>
                      <span>D {pg.todayMeals.dinner}</span>
                      <span className="text-amber-700">Away {pg.todayMeals.away}</span>
                    </div>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => copyInviteUrl(pg)}
                  className="inline-flex items-center gap-1.5 min-h-[40px] rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  {copiedId === pg.id ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                      Invite link copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5 text-slate-400" />
                      Copy Invite Link
                    </>
                  )}
                </button>

                {onOpenOwnerPreview && !pg.archivedAt && (
                  <button
                    type="button"
                    onClick={() => onOpenOwnerPreview(pg.id)}
                    className="ml-auto inline-flex items-center gap-1.5 min-h-[40px] rounded-xl bg-slate-900 px-3.5 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
                  >
                    Open Owner View
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Admin Audit Activity Feed */}
      {auditLogs.length > 0 && (
        <section className="rounded-2xl bg-white border border-slate-200 p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-emerald-600" />
            <h2 className="text-base font-bold text-slate-900">Recent Network Activity</h2>
          </div>
          <ul className="divide-y divide-slate-100 text-xs">
            {auditLogs.slice(0, 8).map((log) => (
              <li key={log.id} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                <p className="text-slate-800">{log.summary}</p>
                <span className="inline-flex items-center gap-1 text-[11px] font-mono text-slate-400 shrink-0">
                  <Clock className="h-3 w-3" />
                  {log.actorEmail} · {new Date(log.createdAt).toLocaleDateString()}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
};
