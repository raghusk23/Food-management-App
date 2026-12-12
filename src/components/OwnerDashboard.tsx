import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Archive,
  BarChart3,
  Bell,
  Building2,
  Check,
  ChefHat,
  Clock,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  Lock,
  MessageSquare,
  Pin,
  Plus,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  Star,
  Trash2,
  UserCheck,
  UserPlus,
  UserX,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import {
  addDaysToDateStr,
  DAY_NAMES,
  DIET_LABELS,
  DIET_PREFERENCES,
  formatCutoffLabel,
  formatShortDate,
  formatWhatsAppCount,
  getCutoffCountdown,
  getDayOfWeekFromDateStr,
  getISTParts,
  MEAL_LABELS,
  MEAL_TYPES,
  SHORT_DAY_NAMES,
  type CutoffConfig,
  type DietPreference,
  type MealType,
} from '../lib/mealRules.ts';
import type {
  BuildingItem,
  MenuDishItem,
  NoticeCategory,
  OwnerOverviewData,
  OwnerRenterItem,
} from '../types/app.ts';
import { SvgLayerStudio } from './SvgLayerStudio.tsx';

export type OwnerTab = 'counts' | 'menu' | 'renters';

interface OwnerDashboardProps {
  activeTab: OwnerTab;
  onTabChange: (tab: OwnerTab) => void;
  onOpenInvitePreview?: (token: string) => void;
}

const NOTICE_CATEGORY_STYLES: Record<NoticeCategory, { label: string; cls: string }> = {
  special: { label: 'Special Meal', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  cutoff: { label: 'Cut-off Notice', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  maintenance: { label: 'Maintenance', cls: 'bg-rose-50 text-rose-800 border-rose-200' },
  general: { label: 'Announcement', cls: 'bg-slate-100 text-slate-700 border-slate-200' },
};

export const OwnerDashboard: React.FC<OwnerDashboardProps> = ({
  activeTab,
  onTabChange,
  onOpenInvitePreview,
}) => {
  const todayIST = useMemo(() => getISTParts().dateStr, []);
  const [selectedDate, setSelectedDate] = useState(todayIST);
  const [data, setData] = useState<OwnerOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [copiedMeal, setCopiedMeal] = useState<string | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);

  // Menu state
  const [selectedDayOfWeek, setSelectedDayOfWeek] = useState<number>(() =>
    getDayOfWeekFromDateStr(todayIST),
  );
  const [newDishText, setNewDishText] = useState<Record<MealType, string>>({
    breakfast: '',
    lunch: '',
    dinner: '',
  });
  const [editingDishId, setEditingDishId] = useState<number | null>(null);
  const [editingDishValue, setEditingDishValue] = useState('');

  // Noticeboard state
  const [noticeForm, setNoticeForm] = useState({
    title: '',
    message: '',
    category: 'special' as NoticeCategory,
    pinned: true,
  });
  const [savingNotice, setSavingNotice] = useState(false);

  // Cut-off form state
  const [cutoffForm, setCutoffForm] = useState<CutoffConfig | null>(null);
  const [savingCutoffs, setSavingCutoffs] = useState(false);
  const [cutoffsSavedMsg, setCutoffsSavedMsg] = useState(false);

  // Buildings & Renters state
  const [newBuildingName, setNewBuildingName] = useState('');
  const [editingBuildingId, setEditingBuildingId] = useState<number | null>(null);
  const [editingBuildingName, setEditingBuildingName] = useState('');

  const [showRenterForm, setShowRenterForm] = useState(false);
  const [editingRenter, setEditingRenter] = useState<OwnerRenterItem | null>(null);
  const [renterForm, setRenterForm] = useState({
    name: '',
    phone: '',
    email: '',
    buildingId: 0,
    roomNumber: '',
    dietPreference: 'veg' as DietPreference,
  });
  const [renterSearch, setRenterSearch] = useState('');
  const [buildingFilter, setBuildingFilter] = useState<number | 'all'>('all');
  const [showArchivedRenters, setShowArchivedRenters] = useState(false);
  const [busyAction, setBusyAction] = useState(false);

  const loadOverview = useCallback(async (targetDate: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch(`/api/owner/overview?date=${encodeURIComponent(targetDate)}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not load owner dashboard.');
      setData(json);
      setCutoffForm(json.pg.cutoffs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load dashboard.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOverview(selectedDate);
  }, [selectedDate, loadOverview]);

  const dateStrip = useMemo(() => {
    return [-1, 0, 1, 2, 3, 4, 5].map((delta) => {
      const ds = addDaysToDateStr(todayIST, delta);
      const dow = getDayOfWeekFromDateStr(ds);
      const dayNum = Number(ds.slice(8, 10));
      return {
        dateStr: ds,
        shortDay: SHORT_DAY_NAMES[dow],
        dayNum,
        isToday: delta === 0,
      };
    });
  }, [todayIST]);

  const handleCopyMealCount = async (mealType: MealType) => {
    if (!data) return;
    const text = formatWhatsAppCount(mealType, data.counts.date, data.counts.meals[mealType]);
    await navigator.clipboard.writeText(text);
    setCopiedMeal(mealType);
    window.setTimeout(() => setCopiedMeal(null), 2000);
  };

  const buildAllWhatsAppSummary = () => {
    if (!data) return '';
    const header = `*${data.pg.name} — Meal Counts (${formatShortDate(data.counts.date)})*`;
    const lines = MEAL_TYPES.map((m) =>
      formatWhatsAppCount(m, data.counts.date, data.counts.meals[m]),
    );
    return `${header}\n${lines.join('\n')}\nAway: ${data.counts.awayCount} / ${data.counts.totalActiveRenters} renters`;
  };

  const handleCopyAllCounts = async () => {
    if (!data) return;
    await navigator.clipboard.writeText(buildAllWhatsAppSummary());
    setCopiedMeal('all');
    window.setTimeout(() => setCopiedMeal(null), 2000);
  };

  const handleCopyInvite = async () => {
    if (!data) return;
    const url = `${window.location.origin}/invite/${data.pg.inviteToken}`;
    await navigator.clipboard.writeText(url);
    setCopiedInvite(true);
    window.setTimeout(() => setCopiedInvite(false), 2000);
  };

  /* ---- Menu actions ---- */
  const handleAddDish = async (mealType: MealType) => {
    const dishName = newDishText[mealType].trim();
    if (!dishName) return;
    setError(null);
    try {
      const res = await authFetch('/api/owner/menu', {
        method: 'POST',
        body: JSON.stringify({ dayOfWeek: selectedDayOfWeek, mealType, dishName }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not add dish.');
      setNewDishText((prev) => ({ ...prev, [mealType]: '' }));
      await loadOverview(selectedDate);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add dish.');
    }
  };

  const handleSaveDishEdit = async (itemId: number) => {
    if (!editingDishValue.trim()) return;
    setError(null);
    try {
      const res = await authFetch(`/api/owner/menu/${itemId}`, {
        method: 'PATCH',
        body: JSON.stringify({ dishName: editingDishValue.trim() }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not update dish.');
      setEditingDishId(null);
      await loadOverview(selectedDate);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update dish.');
    }
  };

  const handleRemoveDish = async (itemId: number) => {
    setError(null);
    try {
      const res = await authFetch(`/api/owner/menu/${itemId}`, {
        method: 'PATCH',
        body: JSON.stringify({ archived: true }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not remove dish.');
      await loadOverview(selectedDate);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove dish.');
    }
  };

  /* ---- Noticeboard actions ---- */
  const handleCreateNotice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noticeForm.title.trim() || !noticeForm.message.trim()) return;
    setSavingNotice(true);
    setError(null);
    try {
      const res = await authFetch('/api/owner/notices', {
        method: 'POST',
        body: JSON.stringify(noticeForm),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not publish notice.');
      setNoticeForm({ title: '', message: '', category: 'special', pinned: true });
      await loadOverview(selectedDate);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not publish notice.');
    } finally {
      setSavingNotice(false);
    }
  };

  const handlePatchNotice = async (
    noticeId: number,
    patch: { pinned?: boolean; archived?: boolean },
  ) => {
    setError(null);
    try {
      const res = await authFetch(`/api/owner/notices/${noticeId}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not update notice.');
      await loadOverview(selectedDate);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update notice.');
    }
  };

  const handleSaveCutoffs = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cutoffForm) return;
    setSavingCutoffs(true);
    setError(null);
    try {
      const res = await authFetch('/api/owner/cutoffs', {
        method: 'PUT',
        body: JSON.stringify(cutoffForm),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not save cut-off times.');
      setCutoffsSavedMsg(true);
      window.setTimeout(() => setCutoffsSavedMsg(false), 2200);
      await loadOverview(selectedDate);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save cut-off times.');
    } finally {
      setSavingCutoffs(false);
    }
  };

  /* ---- Buildings actions ---- */
  const handleAddBuilding = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBuildingName.trim()) return;
    setBusyAction(true);
    setError(null);
    try {
      const res = await authFetch('/api/owner/buildings', {
        method: 'POST',
        body: JSON.stringify({ name: newBuildingName.trim() }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not add building.');
      setNewBuildingName('');
      await loadOverview(selectedDate);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add building.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleUpdateBuilding = async (
    building: BuildingItem,
    patch: { name?: string; archived?: boolean },
  ) => {
    setError(null);
    try {
      const res = await authFetch(`/api/owner/buildings/${building.id}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not update building.');
      setEditingBuildingId(null);
      await loadOverview(selectedDate);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update building.');
    }
  };

  /* ---- Renters actions ---- */
  const activeBuildings = useMemo(
    () => (data?.buildings ?? []).filter((b) => !b.archivedAt),
    [data],
  );

  const openAddRenter = () => {
    setEditingRenter(null);
    setRenterForm({
      name: '',
      phone: '',
      email: '',
      buildingId: activeBuildings[0]?.id ?? 0,
      roomNumber: '',
      dietPreference: 'veg',
    });
    setShowRenterForm(true);
  };

  const openEditRenter = (r: OwnerRenterItem) => {
    setShowRenterForm(false);
    setEditingRenter(r);
    setRenterForm({
      name: r.name,
      phone: r.phone,
      email: r.email,
      buildingId: r.buildingId,
      roomNumber: r.roomNumber,
      dietPreference: r.dietPreference ?? 'veg',
    });
  };

  const handleSaveRenter = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyAction(true);
    setError(null);
    try {
      const url = editingRenter ? `/api/owner/renters/${editingRenter.id}` : '/api/owner/renters';
      const method = editingRenter ? 'PATCH' : 'POST';
      const res = await authFetch(url, {
        method,
        body: JSON.stringify(renterForm),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not save renter.');
      setShowRenterForm(false);
      setEditingRenter(null);
      await loadOverview(selectedDate);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save renter.');
    } finally {
      setBusyAction(false);
    }
  };

  const handlePatchRenter = async (
    renterId: number,
    patch: { buildingId?: number; status?: 'approved' | 'rejected'; archived?: boolean },
  ) => {
    setError(null);
    try {
      const res = await authFetch(`/api/owner/renters/${renterId}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not update renter.');
      await loadOverview(selectedDate);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update renter.');
    }
  };

  const pendingRenters = useMemo(
    () => (data?.renters ?? []).filter((r) => r.status === 'pending' && !r.archivedAt),
    [data],
  );

  const directoryRenters = useMemo(() => {
    const q = renterSearch.trim().toLowerCase();
    const list = (data?.renters ?? []).filter((r) => r.status !== 'pending');
    return list.filter((r) => {
      const archiveMatch = showArchivedRenters ? !!r.archivedAt : !r.archivedAt;
      const bMatch = buildingFilter === 'all' || r.buildingId === buildingFilter;
      if (!archiveMatch || !bMatch) return false;
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        r.roomNumber.toLowerCase().includes(q) ||
        r.phone.toLowerCase().includes(q) ||
        r.email.toLowerCase().includes(q)
      );
    });
  }, [data, showArchivedRenters, buildingFilter, renterSearch]);

  const exportDirectoryCsv = () => {
    if (!data) return;
    const rows = [
      ['Name', 'Building', 'Room', 'Phone', 'Email', 'Diet', 'Status'],
      ...directoryRenters.map((r) => [
        r.name,
        r.buildingName,
        r.roomNumber,
        r.phone,
        r.email,
        DIET_LABELS[r.dietPreference ?? 'veg'],
        r.archivedAt ? 'Archived' : r.status,
      ]),
    ];
    const csv = rows
      .map((cols) => cols.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${data.pg.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-renters.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <div className="h-10 w-56 rounded-xl bg-slate-200/70 animate-pulse" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-52 rounded-2xl bg-white border border-slate-200 animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="rounded-2xl bg-white border border-slate-200 p-8 text-center">
        <p className="text-base font-bold text-slate-900">No PG assigned to this owner account</p>
        <p className="mt-1 text-sm text-slate-600">
          {error || 'Ask your Admin to assign your login email to a PG property.'}
        </p>
      </div>
    );
  }

  const maxForecastVal = Math.max(
    1,
    ...(data.forecast7d ?? []).flatMap((f) => [f.breakfast, f.lunch, f.dinner]),
  );

  return (
    <div className="space-y-6 pb-24 lg:pb-10">
      {/* Header Summary */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            {data.pg.name}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {data.pg.city} · Main Kitchen · {activeBuildings.length} Buildings · Timezone Asia/Kolkata
          </p>
        </div>

        {/* Desktop Sub-tab Bar */}
        <div className="hidden lg:flex items-center gap-1 rounded-xl bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => onTabChange('counts')}
            className={`min-h-[40px] rounded-lg px-4 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'counts' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Counts &amp; Forecast
          </button>
          <button
            type="button"
            onClick={() => onTabChange('menu')}
            className={`min-h-[40px] rounded-lg px-4 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'menu' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Menu, Notices &amp; Cut-offs
          </button>
          <button
            type="button"
            onClick={() => onTabChange('renters')}
            className={`min-h-[40px] rounded-lg px-4 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'renters' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Renters &amp; Buildings{pendingRenters.length > 0 ? ` (${pendingRenters.length})` : ''}
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}

      {/* ==================== TAB 1: KITCHEN COUNTS & FORECAST ==================== */}
      {activeTab === 'counts' && (
        <div className="space-y-5">
          {/* Date Scroller + Copy All + WhatsApp Direct Share */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {dateStrip.map((d) => {
                const active = d.dateStr === selectedDate;
                return (
                  <button
                    key={d.dateStr}
                    type="button"
                    onClick={() => setSelectedDate(d.dateStr)}
                    className={`flex flex-col items-center justify-center min-w-[56px] min-h-[54px] rounded-xl px-2.5 py-1.5 transition-colors shrink-0 cursor-pointer ${
                      active
                        ? 'bg-slate-900 text-white shadow-xs'
                        : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span className={`text-[11px] font-medium ${active ? 'text-slate-300' : 'text-slate-500'}`}>
                      {d.isToday ? 'Today' : d.shortDay}
                    </span>
                    <span className="text-sm font-bold font-mono tabular-nums">{d.dayNum}</span>
                  </button>
                );
              })}
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => {
                  if (e.target.value) setSelectedDate(e.target.value);
                }}
                aria-label="Pick date"
                className="min-h-[54px] rounded-xl border border-slate-200 bg-white px-3 text-xs font-mono text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-600 shrink-0"
              />
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleCopyAllCounts}
                className="inline-flex items-center justify-center gap-2 min-h-[44px] rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap cursor-pointer"
              >
                {copiedMeal === 'all' ? (
                  <>
                    <Check className="h-4 w-4 text-emerald-600" />
                    Copied All
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4 text-slate-500" />
                    Copy All Counts
                  </>
                )}
              </button>
              <a
                href={`https://wa.me/?text=${encodeURIComponent(buildAllWhatsAppSummary())}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] rounded-xl bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-700 transition-colors whitespace-nowrap"
              >
                <Send className="h-3.5 w-3.5" />
                WhatsApp
              </a>
            </div>
          </div>

          {/* Away & Active Renters Summary Strip (Numbers Only — Privacy Enforced) */}
          <div className="rounded-2xl bg-white border border-slate-200 px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 shadow-xs">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
              <div>
                <p className="text-xs text-slate-500">Active Renters</p>
                <p className="text-xl font-bold font-mono tabular-nums text-slate-900">
                  {data.counts.totalActiveRenters}
                </p>
              </div>
              <div className="h-8 w-px bg-slate-200 hidden sm:block" />
              <div>
                <p className="text-xs text-slate-500">Away on {formatShortDate(data.counts.date)}</p>
                <p className="text-xl font-bold font-mono tabular-nums text-amber-700">
                  {data.counts.awayCount}
                </p>
              </div>
              <div className="h-8 w-px bg-slate-200 hidden sm:block" />
              <div>
                <p className="text-xs text-slate-500">Total Plates Today</p>
                <p className="text-xl font-bold font-mono tabular-nums text-emerald-700">
                  {data.counts.meals.breakfast.total +
                    data.counts.meals.lunch.total +
                    data.counts.meals.dinner.total}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 text-xs text-slate-500">
              <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" />
              <span>Privacy enforced: only headcounts &amp; diet totals are shown; skips stay private.</span>
            </div>
          </div>

          {/* Meal Count Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {MEAL_TYPES.map((mealType) => {
              const summary = data.counts.meals[mealType];
              const countdown = getCutoffCountdown(data.counts.date, mealType, data.pg.cutoffs);
              const dow = getDayOfWeekFromDateStr(data.counts.date);
              const dishes = data.menuItems
                .filter((m) => m.dayOfWeek === dow && m.mealType === mealType)
                .map((m) => m.dishName);
              const whatsappPreview = formatWhatsAppCount(mealType, data.counts.date, summary);
              const diet = summary.byDiet;

              return (
                <article
                  key={mealType}
                  className="rounded-2xl bg-white border border-slate-200 p-5 flex flex-col justify-between gap-5 shadow-xs"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-lg font-bold text-slate-900">{MEAL_LABELS[mealType]}</h2>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          countdown.locked
                            ? 'bg-slate-100 text-slate-600'
                            : countdown.urgent
                              ? 'bg-amber-50 text-amber-800 border border-amber-200'
                              : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        }`}
                      >
                        {countdown.locked ? <Lock className="h-3 w-3" /> : <Clock className="h-3 w-3" />}
                        {countdown.locked ? 'Finalized' : countdown.label}
                      </span>
                    </div>

                    <div className="mt-4 flex items-baseline gap-2">
                      <span className="text-4xl font-extrabold font-mono tabular-nums text-slate-900">
                        {summary.total}
                      </span>
                      <span className="text-sm text-slate-500">plates to cook</span>
                    </div>

                    {/* Building-wise breakdown with visual bars */}
                    <div className="mt-4 space-y-2.5 border-t border-slate-100 pt-3">
                      {summary.byBuilding.map((b) => {
                        const pct =
                          data.counts.totalActiveRenters > 0
                            ? Math.round((b.count / Math.max(1, summary.total)) * 100)
                            : 0;
                        return (
                          <div key={b.buildingId} className="space-y-1">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-medium text-slate-700">{b.buildingName}</span>
                              <span className="font-mono font-bold tabular-nums text-slate-900">
                                {b.count}
                              </span>
                            </div>
                            <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                              <div
                                className="h-full rounded-full bg-emerald-600 transition-all"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Aggregated Diet Split */}
                    {diet && summary.total > 0 && (
                      <div className="mt-3.5 flex flex-wrap gap-1.5">
                        {diet.veg > 0 && (
                          <span className="rounded-md bg-emerald-50 border border-emerald-200/70 px-2 py-0.5 text-[11px] font-medium text-emerald-800 tabular-nums">
                            Veg: {diet.veg}
                          </span>
                        )}
                        {diet.non_veg > 0 && (
                          <span className="rounded-md bg-rose-50 border border-rose-200/70 px-2 py-0.5 text-[11px] font-medium text-rose-800 tabular-nums">
                            Non-Veg: {diet.non_veg}
                          </span>
                        )}
                        {diet.eggetarian > 0 && (
                          <span className="rounded-md bg-amber-50 border border-amber-200/70 px-2 py-0.5 text-[11px] font-medium text-amber-800 tabular-nums">
                            Egg: {diet.eggetarian}
                          </span>
                        )}
                        {diet.jain > 0 && (
                          <span className="rounded-md bg-slate-100 border border-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-700 tabular-nums">
                            Jain: {diet.jain}
                          </span>
                        )}
                      </div>
                    )}

                    {/* Menu preview */}
                    <p className="mt-3 text-xs text-slate-500 leading-relaxed">
                      <span className="font-semibold text-slate-700">Menu:</span>{' '}
                      {dishes.length > 0 ? dishes.join(', ') : 'No dishes added'}
                    </p>
                  </div>

                  <div className="space-y-2 pt-3 border-t border-slate-100">
                    <p className="text-[11px] font-mono text-slate-500 truncate" title={whatsappPreview}>
                      {whatsappPreview}
                    </p>
                    <button
                      type="button"
                      onClick={() => handleCopyMealCount(mealType)}
                      className="w-full inline-flex items-center justify-center gap-2 min-h-[44px] rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-700 active:scale-[0.99] transition cursor-pointer"
                    >
                      {copiedMeal === mealType ? (
                        <>
                          <Check className="h-4 w-4" />
                          Copied for WhatsApp
                        </>
                      ) : (
                        <>
                          <Copy className="h-4 w-4" />
                          Copy count
                        </>
                      )}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>

          {/* 7-Day Kitchen Demand Forecast + Anonymous Meal Feedback */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* 7-Day Demand Forecast */}
            {data.forecast7d && data.forecast7d.length > 0 && (
              <section className="lg:col-span-7 rounded-2xl bg-white border border-slate-200 p-5 space-y-4 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <BarChart3 className="h-4 w-4 text-emerald-600" />
                      <h2 className="text-base font-bold text-slate-900">
                        7-Day Grocery &amp; Meal Forecast
                      </h2>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Projected plates based on active monthly opt-outs, away ranges, and single-day overrides.
                    </p>
                  </div>
                  <div className="flex items-center gap-3 text-[11px] font-semibold">
                    <span className="inline-flex items-center gap-1 text-slate-700">
                      <span className="h-2.5 w-2.5 rounded-xs bg-amber-500" /> B
                    </span>
                    <span className="inline-flex items-center gap-1 text-slate-700">
                      <span className="h-2.5 w-2.5 rounded-xs bg-emerald-600" /> L
                    </span>
                    <span className="inline-flex items-center gap-1 text-slate-700">
                      <span className="h-2.5 w-2.5 rounded-xs bg-slate-900" /> D
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-7 gap-2 pt-2 items-end h-44">
                  {data.forecast7d.map((pt, idx) => {
                    const bH = Math.max(8, Math.round((pt.breakfast / maxForecastVal) * 100));
                    const lH = Math.max(8, Math.round((pt.lunch / maxForecastVal) * 100));
                    const dH = Math.max(8, Math.round((pt.dinner / maxForecastVal) * 100));
                    return (
                      <button
                        key={pt.date}
                        type="button"
                        onClick={() => setSelectedDate(pt.date)}
                        className={`group flex flex-col items-center gap-2 rounded-xl p-1.5 transition-colors cursor-pointer ${
                          selectedDate === pt.date ? 'bg-emerald-50/70 ring-1 ring-emerald-300' : 'hover:bg-slate-50'
                        }`}
                        title={`${formatShortDate(pt.date)}: B ${pt.breakfast} · L ${pt.lunch} · D ${pt.dinner} (${pt.awayCount} away)`}
                      >
                        <div className="flex items-end gap-1 h-28 w-full justify-center">
                          <div className="w-2.5 rounded-t bg-amber-500 transition-all" style={{ height: `${bH}%` }} />
                          <div className="w-2.5 rounded-t bg-emerald-600 transition-all" style={{ height: `${lH}%` }} />
                          <div className="w-2.5 rounded-t bg-slate-900 transition-all" style={{ height: `${dH}%` }} />
                        </div>
                        <div className="text-center">
                          <p className="text-[11px] font-bold text-slate-800">
                            {idx === 0 ? 'Today' : SHORT_DAY_NAMES[pt.dayOfWeek]}
                          </p>
                          <p className="text-[10px] font-mono text-slate-500 tabular-nums">
                            {pt.breakfast}/{pt.lunch}/{pt.dinner}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Anonymous Meal Feedback Pulse */}
            <section className="lg:col-span-5 rounded-2xl bg-white border border-slate-200 p-5 space-y-4 shadow-xs">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <MessageSquare className="h-4 w-4 text-amber-600" />
                  <h2 className="text-base font-bold text-slate-900">Anonymous Meal Pulse</h2>
                </div>
                {data.feedbackSummary?.averageRating !== null && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-xs font-bold text-amber-800">
                    <Star className="h-3.5 w-3.5 fill-amber-500 text-amber-500" />
                    {data.feedbackSummary.averageRating} ({data.feedbackSummary.totalResponses})
                  </span>
                )}
              </div>

              {!data.feedbackSummary || data.feedbackSummary.totalResponses === 0 ? (
                <p className="py-8 text-center text-xs text-slate-500">
                  No anonymous meal feedback submitted yet. Renters can rate meals from their Today screen.
                </p>
              ) : (
                <div className="space-y-3">
                  <div className="grid grid-cols-3 gap-2 text-center">
                    {MEAL_TYPES.map((m) => {
                      const stat = data.feedbackSummary.byMeal[m];
                      return (
                        <div key={m} className="rounded-xl bg-slate-50 border border-slate-200/70 p-2.5">
                          <p className="text-[11px] font-semibold text-slate-500">{MEAL_LABELS[m]}</p>
                          <p className="mt-0.5 text-sm font-bold font-mono text-slate-900">
                            {stat.average !== null ? `${stat.average} ★` : '—'}
                          </p>
                        </div>
                      );
                    })}
                  </div>

                  {data.feedbackSummary.topTags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {data.feedbackSummary.topTags.map((t) => (
                        <span
                          key={t.tag}
                          className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-700"
                        >
                          {t.tag} · {t.count}
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="space-y-2 max-h-40 overflow-y-auto pr-1">
                    {data.feedbackSummary.recentComments.slice(0, 3).map((c, idx) => (
                      <div key={idx} className="rounded-xl bg-slate-50 border border-slate-200/60 p-2.5 text-xs">
                        <div className="flex items-center justify-between text-[11px] text-slate-500">
                          <span className="font-semibold text-slate-700">
                            {MEAL_LABELS[c.mealType]} · {formatShortDate(c.mealDate)}
                          </span>
                          <span className="font-mono font-bold text-amber-700">{c.rating} ★</span>
                        </div>
                        {c.comment && <p className="mt-1 text-slate-700">"{c.comment}"</p>}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      {/* ==================== TAB 2: MENU, NOTICES & CUT-OFFS ==================== */}
      {activeTab === 'menu' && (
        <div className="space-y-6">
          {/* Weekly Menu Editor */}
          <section className="rounded-2xl bg-white border border-slate-200 p-5 sm:p-6 shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Weekly Menu</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  One shared menu across all buildings in {data.pg.name}.
                </p>
              </div>
              <div className="flex items-center gap-1 overflow-x-auto pb-1">
                {[1, 2, 3, 4, 5, 6, 0].map((dow) => (
                  <button
                    key={dow}
                    type="button"
                    onClick={() => setSelectedDayOfWeek(dow)}
                    className={`min-h-[40px] min-w-[48px] rounded-lg px-2.5 text-xs font-semibold transition-colors cursor-pointer shrink-0 ${
                      selectedDayOfWeek === dow
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {SHORT_DAY_NAMES[dow]}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-5 grid grid-cols-1 md:grid-cols-3 gap-4">
              {MEAL_TYPES.map((mealType) => {
                const items: MenuDishItem[] = data.menuItems.filter(
                  (m) => m.dayOfWeek === selectedDayOfWeek && m.mealType === mealType,
                );
                return (
                  <div
                    key={mealType}
                    className="rounded-xl bg-slate-50 border border-slate-200/80 p-4 flex flex-col justify-between gap-4"
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-bold text-slate-900">
                          {DAY_NAMES[selectedDayOfWeek]} {MEAL_LABELS[mealType]}
                        </h3>
                        <span className="text-xs text-slate-500 tabular-nums">
                          {items.length} dishes
                        </span>
                      </div>

                      <ul className="mt-3 divide-y divide-slate-200/70">
                        {items.length === 0 ? (
                          <li className="py-3 text-xs text-slate-500">No dishes scheduled yet.</li>
                        ) : (
                          items.map((item) => (
                            <li key={item.id} className="py-2 flex items-center justify-between gap-2">
                              {editingDishId === item.id ? (
                                <div className="flex items-center gap-1.5 w-full">
                                  <input
                                    type="text"
                                    value={editingDishValue}
                                    onChange={(e) => setEditingDishValue(e.target.value)}
                                    className="flex-1 min-h-[36px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => handleSaveDishEdit(item.id)}
                                    className="min-h-[36px] px-2.5 rounded-lg bg-emerald-600 text-xs font-semibold text-white cursor-pointer"
                                  >
                                    Save
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingDishId(null)}
                                    className="min-h-[36px] px-2 rounded-lg text-slate-500 hover:bg-slate-200 cursor-pointer"
                                  >
                                    <X className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              ) : (
                                <>
                                  <span className="text-sm text-slate-800">{item.dishName}</span>
                                  <div className="flex items-center gap-0.5 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingDishId(item.id);
                                        setEditingDishValue(item.dishName);
                                      }}
                                      className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-white cursor-pointer"
                                      aria-label={`Edit ${item.dishName}`}
                                    >
                                      <Edit3 className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleRemoveDish(item.id)}
                                      className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-rose-600 hover:bg-white cursor-pointer"
                                      aria-label={`Remove ${item.dishName}`}
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                </>
                              )}
                            </li>
                          ))
                        )}
                      </ul>
                    </div>

                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={newDishText[mealType]}
                        onChange={(e) =>
                          setNewDishText((prev) => ({ ...prev, [mealType]: e.target.value }))
                        }
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddDish(mealType);
                          }
                        }}
                        placeholder={`Add ${mealType} dish...`}
                        className="flex-1 min-h-[42px] rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      />
                      <button
                        type="button"
                        onClick={() => handleAddDish(mealType)}
                        className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl bg-slate-900 text-white hover:bg-slate-800 cursor-pointer shrink-0"
                        aria-label={`Add dish to ${mealType}`}
                      >
                        <Plus className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Kitchen Noticeboard Manager */}
          <section className="rounded-2xl bg-white border border-slate-200 p-5 sm:p-6 shadow-xs">
            <div className="flex items-center gap-2">
              <Bell className="h-4 w-4 text-amber-600" />
              <h2 className="text-lg font-bold text-slate-900">Dining Hall Noticeboard</h2>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Post announcements for all renters (special meals, schedule changes, or maintenance alerts).
            </p>

            <div className="mt-4 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              <form
                onSubmit={handleCreateNotice}
                className="lg:col-span-5 rounded-xl bg-slate-50 border border-slate-200/80 p-4 space-y-3"
              >
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Notice Title
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={100}
                    value={noticeForm.title}
                    onChange={(e) => setNoticeForm((n) => ({ ...n, title: e.target.value }))}
                    placeholder="e.g., Sunday Special Feast"
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 bg-white px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Message
                  </label>
                  <textarea
                    rows={2}
                    required
                    maxLength={300}
                    value={noticeForm.message}
                    onChange={(e) => setNoticeForm((n) => ({ ...n, message: e.target.value }))}
                    placeholder="Details for residents..."
                    className="w-full rounded-xl border border-slate-200 bg-white p-3 text-sm"
                  />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <select
                    value={noticeForm.category}
                    onChange={(e) =>
                      setNoticeForm((n) => ({
                        ...n,
                        category: e.target.value as NoticeCategory,
                      }))
                    }
                    className="min-h-[40px] rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold"
                  >
                    <option value="special">Special Meal</option>
                    <option value="cutoff">Cut-off Notice</option>
                    <option value="maintenance">Maintenance</option>
                    <option value="general">General</option>
                  </select>
                  <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={noticeForm.pinned}
                      onChange={(e) =>
                        setNoticeForm((n) => ({ ...n, pinned: e.target.checked }))
                      }
                      className="h-4 w-4 rounded border-slate-300 text-emerald-600"
                    />
                    Pin top
                  </label>
                </div>
                <button
                  type="submit"
                  disabled={savingNotice}
                  className="w-full min-h-[42px] rounded-xl bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
                >
                  {savingNotice ? 'Publishing...' : 'Publish Notice'}
                </button>
              </form>

              <div className="lg:col-span-7 space-y-2.5">
                {(data.notices ?? []).length === 0 ? (
                  <p className="py-8 text-center text-xs text-slate-500">
                    No active dining hall notices.
                  </p>
                ) : (
                  data.notices.map((notice) => {
                    const meta = NOTICE_CATEGORY_STYLES[notice.category] ?? NOTICE_CATEGORY_STYLES.general;
                    return (
                      <div
                        key={notice.id}
                        className="rounded-xl border border-slate-200 bg-white p-3.5 flex items-start justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${meta.cls}`}>
                              {meta.label}
                            </span>
                            {notice.pinned && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700">
                                <Pin className="h-3 w-3" /> Pinned
                              </span>
                            )}
                          </div>
                          <h3 className="mt-1.5 text-sm font-bold text-slate-900">{notice.title}</h3>
                          <p className="mt-0.5 text-xs text-slate-600">{notice.message}</p>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handlePatchNotice(notice.id, { pinned: !notice.pinned })}
                            className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
                            title={notice.pinned ? 'Unpin' : 'Pin to top'}
                          >
                            <Pin className={`h-3.5 w-3.5 ${notice.pinned ? 'text-emerald-600' : ''}`} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handlePatchNotice(notice.id, { archived: true })}
                            className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                            title="Archive notice"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </section>

          {/* Meal Cut-off Times (Asia/Kolkata) */}
          {cutoffForm && (
            <form
              onSubmit={handleSaveCutoffs}
              className="rounded-2xl bg-white border border-slate-200 p-5 sm:p-6 shadow-xs"
            >
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">Meal Cut-off Times (IST)</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Renters cannot change a meal choice after its cut-off time. Enforced on the server in Asia/Kolkata.
                  </p>
                </div>
                {cutoffsSavedMsg && (
                  <span className="text-xs font-semibold text-emerald-700">Cut-off times saved</span>
                )}
              </div>

              <div className="mt-5 grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-slate-700">
                    Breakfast Cut-off
                  </label>
                  <input
                    type="time"
                    required
                    value={cutoffForm.breakfastCutoffTime}
                    onChange={(e) =>
                      setCutoffForm((c) => (c ? { ...c, breakfastCutoffTime: e.target.value } : c))
                    }
                    className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 font-mono text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                  <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={cutoffForm.breakfastCutoffPrevDay}
                      onChange={(e) =>
                        setCutoffForm((c) =>
                          c ? { ...c, breakfastCutoffPrevDay: e.target.checked } : c,
                        )
                      }
                      className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-600"
                    />
                    Lock on previous day (default: 9 PM prev day)
                  </label>
                </div>

                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-slate-700">
                    Lunch Cut-off (Same Day)
                  </label>
                  <input
                    type="time"
                    required
                    value={cutoffForm.lunchCutoffTime}
                    onChange={(e) =>
                      setCutoffForm((c) => (c ? { ...c, lunchCutoffTime: e.target.value } : c))
                    }
                    className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 font-mono text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                  <p className="text-xs text-slate-500">Default: 8:00 AM IST</p>
                </div>

                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-slate-700">
                    Dinner Cut-off (Same Day)
                  </label>
                  <input
                    type="time"
                    required
                    value={cutoffForm.dinnerCutoffTime}
                    onChange={(e) =>
                      setCutoffForm((c) => (c ? { ...c, dinnerCutoffTime: e.target.value } : c))
                    }
                    className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 font-mono text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                  <p className="text-xs text-slate-500">Default: 2:00 PM IST</p>
                </div>
              </div>

              <div className="mt-5 flex justify-end">
                <button
                  type="submit"
                  disabled={savingCutoffs}
                  className="min-h-[44px] rounded-xl bg-emerald-600 px-5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
                >
                  {savingCutoffs ? 'Saving...' : 'Save Cut-off Times'}
                </button>
              </div>
            </form>
          )}

          {/* Editable Layered SVG Menu Board Studio */}
          <SvgLayerStudio pgName={data.pg.name} />
        </div>
      )}

      {/* ==================== TAB 3: RENTERS & BUILDINGS ==================== */}
      {activeTab === 'renters' && (
        <div className="space-y-6">
          {/* Invite Link Card */}
          <section className="rounded-2xl bg-white border border-slate-200 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs">
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900">Renter Registration Invite Link</h2>
              <p className="mt-0.5 text-xs text-slate-600">
                Share on WhatsApp or give invite code <code className="font-mono font-bold text-emerald-700">{data.pg.inviteToken}</code> so renters register directly.
              </p>
              <p className="mt-2 font-mono text-xs text-slate-500 truncate">
                {`${window.location.origin}/invite/${data.pg.inviteToken}`}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleCopyInvite}
                className="inline-flex items-center gap-2 min-h-[44px] rounded-xl bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer whitespace-nowrap"
              >
                {copiedInvite ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                {copiedInvite ? 'Link Copied' : 'Copy Invite Link'}
              </button>
              <a
                href={`https://wa.me/?text=${encodeURIComponent(
                  `Join ${data.pg.name} on ThaliCount to manage your daily meals:\n${window.location.origin}/invite/${data.pg.inviteToken}`,
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 min-h-[44px] rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 whitespace-nowrap"
              >
                <Send className="h-3.5 w-3.5" />
                WhatsApp
              </a>
              {onOpenInvitePreview && (
                <button
                  type="button"
                  onClick={() => onOpenInvitePreview(data.pg.inviteToken)}
                  className="inline-flex items-center gap-1.5 min-h-[44px] rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Preview Form
                </button>
              )}
            </div>
          </section>

          {/* Pending Approvals Queue */}
          {pendingRenters.length > 0 && (
            <section className="rounded-2xl bg-white border border-amber-200 p-5 space-y-3 shadow-xs">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Pending Renter Approvals ({pendingRenters.length})
                </h2>
                <p className="text-xs text-slate-600">
                  Approve to include them in meal counts, or reject invalid requests.
                </p>
              </div>
              <div className="divide-y divide-slate-100">
                {pendingRenters.map((r) => (
                  <div
                    key={r.id}
                    className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div>
                      <p className="text-sm font-bold text-slate-900">
                        {r.name}{' '}
                        <span className="ml-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                          {DIET_LABELS[r.dietPreference ?? 'veg']}
                        </span>
                      </p>
                      <p className="text-xs text-slate-600">
                        {r.buildingName} · Room {r.roomNumber} · {r.phone} · {r.email}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handlePatchRenter(r.id, { status: 'approved' })}
                        className="inline-flex items-center gap-1.5 min-h-[40px] rounded-xl bg-emerald-600 px-3.5 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                      >
                        <UserCheck className="h-3.5 w-3.5" />
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => handlePatchRenter(r.id, { status: 'rejected' })}
                        className="inline-flex items-center gap-1.5 min-h-[40px] rounded-xl border border-rose-200 bg-white px-3.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 cursor-pointer"
                      >
                        <UserX className="h-3.5 w-3.5" />
                        Reject
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Buildings & Renters Responsive 2-column Layout on Desktop */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Buildings Column */}
            <section className="lg:col-span-4 rounded-2xl bg-white border border-slate-200 p-5 space-y-4 shadow-xs">
              <div>
                <h2 className="text-base font-bold text-slate-900">Buildings</h2>
                <p className="text-xs text-slate-500">
                  Archive instead of deleting so past building-wise counts never change.
                </p>
              </div>

              <form onSubmit={handleAddBuilding} className="flex items-center gap-2">
                <input
                  type="text"
                  value={newBuildingName}
                  onChange={(e) => setNewBuildingName(e.target.value)}
                  placeholder="Add building (e.g. Building C)"
                  className="flex-1 min-h-[44px] rounded-xl border border-slate-200 px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
                <button
                  type="submit"
                  disabled={busyAction}
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-slate-900 text-white hover:bg-slate-800 cursor-pointer shrink-0"
                  aria-label="Add building"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </form>

              <ul className="divide-y divide-slate-100">
                {data.buildings.map((b) => {
                  const activeCount = data.renters.filter(
                    (r) => r.buildingId === b.id && r.status === 'approved' && !r.archivedAt,
                  ).length;
                  return (
                    <li key={b.id} className="py-3 flex items-center justify-between gap-2">
                      {editingBuildingId === b.id ? (
                        <div className="flex items-center gap-1.5 w-full">
                          <input
                            type="text"
                            value={editingBuildingName}
                            onChange={(e) => setEditingBuildingName(e.target.value)}
                            className="flex-1 min-h-[38px] rounded-lg border border-slate-300 px-2.5 text-xs"
                          />
                          <button
                            type="button"
                            onClick={() => handleUpdateBuilding(b, { name: editingBuildingName })}
                            className="min-h-[38px] px-3 rounded-lg bg-emerald-600 text-xs font-semibold text-white cursor-pointer"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingBuildingId(null)}
                            className="min-h-[38px] px-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ) : (
                        <>
                          <div>
                            <p className={`text-sm font-semibold ${b.archivedAt ? 'text-slate-400 line-through' : 'text-slate-900'}`}>
                              {b.name}
                            </p>
                            <p className="text-xs text-slate-500 tabular-nums">
                              {activeCount} active renters {b.archivedAt ? '· Archived' : ''}
                            </p>
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingBuildingId(b.id);
                                setEditingBuildingName(b.name);
                              }}
                              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
                              aria-label={`Rename ${b.name}`}
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleUpdateBuilding(b, { archived: !b.archivedAt })}
                              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
                              aria-label={b.archivedAt ? `Restore ${b.name}` : `Archive ${b.name}`}
                            >
                              {b.archivedAt ? (
                                <RotateCcw className="h-3.5 w-3.5 text-emerald-600" />
                              ) : (
                                <Archive className="h-3.5 w-3.5 text-amber-600" />
                              )}
                            </button>
                          </div>
                        </>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>

            {/* Renters Directory Column */}
            <section className="lg:col-span-8 rounded-2xl bg-white border border-slate-200 p-5 space-y-4 shadow-xs">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900">Renters Directory</h2>
                  <p className="text-xs text-slate-500">
                    Manage rooms, move renters between buildings, or archive departing renters. Meal choices stay private.
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={exportDirectoryCsv}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[42px] rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Export CSV
                  </button>
                  <button
                    type="button"
                    onClick={openAddRenter}
                    disabled={activeBuildings.length === 0}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[42px] rounded-xl bg-slate-900 px-3.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    Add Renter
                  </button>
                </div>
              </div>

              {/* Filter & Search controls */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={renterSearch}
                    onChange={(e) => setRenterSearch(e.target.value)}
                    placeholder="Search name, room, phone, or email..."
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>

                <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1">
                  <button
                    type="button"
                    onClick={() => setBuildingFilter('all')}
                    className={`min-h-[34px] rounded-lg px-3 text-xs font-semibold cursor-pointer ${
                      buildingFilter === 'all' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    All
                  </button>
                  {activeBuildings.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => setBuildingFilter(b.id)}
                      className={`min-h-[34px] rounded-lg px-3 text-xs font-semibold cursor-pointer ${
                        buildingFilter === b.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                      }`}
                    >
                      {b.name}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setShowArchivedRenters((v) => !v)}
                  className={`min-h-[38px] rounded-xl border px-3 text-xs font-semibold cursor-pointer ${
                    showArchivedRenters
                      ? 'border-amber-300 bg-amber-50 text-amber-800'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {showArchivedRenters ? 'Showing Archived' : 'View Archived'}
                </button>
              </div>

              {/* Add / Edit Renter Inline Form */}
              {(showRenterForm || editingRenter) && (
                <form
                  onSubmit={handleSaveRenter}
                  className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-slate-900">
                      {editingRenter ? `Edit ${editingRenter.name}` : 'Add Renter'}
                    </h3>
                    <button
                      type="button"
                      onClick={() => {
                        setShowRenterForm(false);
                        setEditingRenter(null);
                      }}
                      className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200 cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      required
                      placeholder="Full name"
                      value={renterForm.name}
                      onChange={(e) => setRenterForm((f) => ({ ...f, name: e.target.value }))}
                      className="min-h-[42px] rounded-xl border border-slate-200 bg-white px-3 text-sm"
                    />
                    <input
                      type="tel"
                      required
                      placeholder="Phone (+91 ...)"
                      value={renterForm.phone}
                      onChange={(e) => setRenterForm((f) => ({ ...f, phone: e.target.value }))}
                      className="min-h-[42px] rounded-xl border border-slate-200 bg-white px-3 text-sm"
                    />
                    <input
                      type="email"
                      required
                      placeholder="Login email"
                      value={renterForm.email}
                      onChange={(e) => setRenterForm((f) => ({ ...f, email: e.target.value }))}
                      className="min-h-[42px] rounded-xl border border-slate-200 bg-white px-3 text-sm"
                    />
                    <select
                      value={renterForm.dietPreference}
                      onChange={(e) =>
                        setRenterForm((f) => ({
                          ...f,
                          dietPreference: e.target.value as DietPreference,
                        }))
                      }
                      className="min-h-[42px] rounded-xl border border-slate-200 bg-white px-3 text-sm"
                    >
                      {DIET_PREFERENCES.map((d) => (
                        <option key={d} value={d}>
                          {DIET_LABELS[d]}
                        </option>
                      ))}
                    </select>
                    <div className="sm:col-span-2 flex gap-2">
                      <select
                        value={renterForm.buildingId}
                        onChange={(e) =>
                          setRenterForm((f) => ({ ...f, buildingId: Number(e.target.value) }))
                        }
                        className="flex-1 min-h-[42px] rounded-xl border border-slate-200 bg-white px-3 text-sm"
                      >
                        {activeBuildings.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        required
                        placeholder="Room"
                        value={renterForm.roomNumber}
                        onChange={(e) =>
                          setRenterForm((f) => ({ ...f, roomNumber: e.target.value }))
                        }
                        className="w-32 min-h-[42px] rounded-xl border border-slate-200 bg-white px-3 text-sm"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setShowRenterForm(false);
                        setEditingRenter(null);
                      }}
                      className="min-h-[40px] rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={busyAction}
                      className="min-h-[40px] rounded-xl bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                    >
                      {busyAction ? 'Saving...' : editingRenter ? 'Save Renter' : 'Add Renter'}
                    </button>
                  </div>
                </form>
              )}

              {/* Renters List */}
              {directoryRenters.length === 0 ? (
                <p className="py-8 text-center text-sm text-slate-500">
                  No renters match this filter.
                </p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {directoryRenters.map((r) => (
                    <div
                      key={r.id}
                      className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-900">
                          {r.name}{' '}
                          <span className="font-normal text-xs text-slate-500">
                            · Room {r.roomNumber}
                          </span>
                          <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                            {DIET_LABELS[r.dietPreference ?? 'veg']}
                          </span>
                        </p>
                        <p className="text-xs text-slate-500 truncate">
                          {r.buildingName} · {r.phone} · {r.email}
                          {r.status === 'rejected' ? ' · Rejected' : ''}
                          {r.archivedAt ? ' · Archived' : ''}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {!r.archivedAt && activeBuildings.length > 1 && (
                          <select
                            aria-label={`Move ${r.name} to building`}
                            value={r.buildingId}
                            onChange={(e) =>
                              handlePatchRenter(r.id, { buildingId: Number(e.target.value) })
                            }
                            className="min-h-[38px] rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700"
                          >
                            {activeBuildings.map((b) => (
                              <option key={b.id} value={b.id}>
                                {b.name}
                              </option>
                            ))}
                          </select>
                        )}
                        <button
                          type="button"
                          onClick={() => openEditRenter(r)}
                          className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
                          aria-label={`Edit ${r.name}`}
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handlePatchRenter(r.id, { archived: !r.archivedAt })}
                          className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
                          aria-label={r.archivedAt ? `Restore ${r.name}` : `Archive ${r.name}`}
                          title={r.archivedAt ? 'Restore renter' : 'Archive renter'}
                        >
                          {r.archivedAt ? (
                            <RotateCcw className="h-3.5 w-3.5 text-emerald-600" />
                          ) : (
                            <Archive className="h-3.5 w-3.5 text-amber-600" />
                          )}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      {/* Mobile Fixed Bottom Tab Bar (Thumb-Zone Anchor) */}
      <nav
        aria-label="Owner navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe"
      >
        <div className="grid grid-cols-3 h-16">
          <button
            type="button"
            onClick={() => onTabChange('counts')}
            className={`flex flex-col items-center justify-center gap-1 text-[11px] font-semibold cursor-pointer ${
              activeTab === 'counts' ? 'text-emerald-700' : 'text-slate-500'
            }`}
          >
            <ChefHat className="h-5 w-5" />
            <span>Counts</span>
          </button>
          <button
            type="button"
            onClick={() => onTabChange('menu')}
            className={`flex flex-col items-center justify-center gap-1 text-[11px] font-semibold cursor-pointer ${
              activeTab === 'menu' ? 'text-emerald-700' : 'text-slate-500'
            }`}
          >
            <UtensilsCrossed className="h-5 w-5" />
            <span>Menu</span>
          </button>
          <button
            type="button"
            onClick={() => onTabChange('renters')}
            className={`flex flex-col items-center justify-center gap-1 text-[11px] font-semibold cursor-pointer ${
              activeTab === 'renters' ? 'text-emerald-700' : 'text-slate-500'
            }`}
          >
            <Building2 className="h-5 w-5" />
            <span>
              Renters{pendingRenters.length > 0 ? ` (${pendingRenters.length})` : ''}
            </span>
          </button>
        </div>
      </nav>
    </div>
  );
};
