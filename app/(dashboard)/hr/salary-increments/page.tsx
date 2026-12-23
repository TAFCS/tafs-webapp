"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import toast from "react-hot-toast";
import { ChevronDown, TrendingUp, X } from "lucide-react";
import {
  AmountInput,
  AllFiltersButton, Banner, Button, CheckList, Checkbox, cx, EmptyState, Field, FilterChips, FilterGroup, FilterLayout, FilterPill, FiltersPanel,
  IconButton, inputCls, Modal, MultiSelect, num, PageHeader, Panel, rowCls, SearchPill, Select, StatCard, Tabs, td, th, thNum, toggleIn, useFiltersPanel,
  type FilterChip, type FilterOption,
} from "@/components/ui";
import { serializeIds } from "@/components/filters/filter-params";
import { useAuthState } from "@/context/AuthContext";
import { Department, hrService, SalaryIncrementAnalytics, SalaryIncrementDueRow, SalaryIncrementMode, SalaryIncrementPreview, SalaryIncrementSettings, ScheduledSalaryIncrement, Segment } from "@/lib/hr.service";
import { segmentsForCampuses } from "@/lib/segments";
import { Campus, campusesService } from "@/lib/campuses.service";
import { IncrementStart } from "./_components/IncrementStart";
import { ScheduledIncrements } from "./_components/ScheduledIncrements";
import { fmtDate } from "@/lib/pay-months";
import { extractApiErrorMessage } from "@/lib/section-allocation";
import { useSalaryIncrementsAccess } from "@/hooks/use-salary-increments-access";
import { useLockedCampusId } from "@/hooks/use-tile-access";
import { todayPk } from "@/lib/report-url-params";

const money = (n: number | null | undefined) => `Rs. ${Number(n ?? 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const today = () => todayPk();
const EMPLOYMENT_TYPES: FilterOption<string>[] = ["Full-time", "Part-time", "Contract", "Temporary"].map((t) => ({ id: t, label: t }));
type DueStatus = "due" | "upcoming";
const STATUSES: FilterOption<DueStatus>[] = [
  { id: "due", label: "Due / overdue" },
  { id: "upcoming", label: "Upcoming" },
];
const VIEWS = ["workspace", "scheduled", "history"] as const;
type View = (typeof VIEWS)[number];
const idsIn = (value: string | null) => (value ?? "").split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0);

function SalaryIncrements() {
  const { user } = useAuthState();
  const lockedCampusId = useLockedCampusId();
  const canView = user?.permissions?.includes("hr.employees.view") || user?.role === "SUPER_ADMIN";
  const access = useSalaryIncrementsAccess();
  const campusScoped = lockedCampusId != null;
  const params = useSearchParams();
  const pathname = usePathname();

  const [rows, setRows] = useState<SalaryIncrementDueRow[]>([]);
  const [campuses, setCampuses] = useState<Campus[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [segments, setSegments] = useState<Segment[]>([]);
  const [settings, setSettings] = useState<SalaryIncrementSettings | null>(null);
  const [analytics, setAnalytics] = useState<SalaryIncrementAnalytics | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeView, setActiveView] = useState<View>(() => VIEWS.find((v) => v === params.get("view")) ?? "workspace");
  const [scheduled, setScheduled] = useState<ScheduledSalaryIncrement[] | null>(null);
  const [scheduledError, setScheduledError] = useState<string | null>(null);
  const [showPolicy, setShowPolicy] = useState(false);

  const [status, setStatus] = useState<DueStatus[]>(() => {
    // The page opens on who is due; "all" in the link means the filter was cleared.
    const asked = params.get("status");
    return asked == null ? ["due"] : STATUSES.map((s) => s.id).filter((s) => asked.split(",").includes(s));
  });
  const [campusIds, setCampusIds] = useState<number[]>(() => idsIn(params.get("campus")));
  const [deptIds, setDeptIds] = useState<number[]>(() => idsIn(params.get("department")));
  const [segIds, setSegIds] = useState<number[]>(() => idsIn(params.get("segment")));

  // Segments differ by campus (campus_segments), so the Segment filter only
  // offers what the campuses in play actually run. A campus-scoped user is
  // narrowed to their own campus even though the Campus filter is hidden.
  const segmentFilterCampusIds = useMemo(
    () => (campusScoped && lockedCampusId != null ? [lockedCampusId] : campusIds),
    [campusScoped, lockedCampusId, campusIds],
  );
  const segmentOptions = useMemo(
    () => segmentsForCampuses(segments, segmentFilterCampusIds),
    [segments, segmentFilterCampusIds],
  );

  // Narrowing the campus must narrow what is actually applied too, or the
  // query keeps filtering on a segment the user can no longer see selected.
  useEffect(() => {
    if (!segments.length) return; // not loaded yet: keep what the link asked for
    setSegIds((prev) => {
      const next = prev.filter((id) => segmentOptions.some((s) => s.id === id));
      return next.length === prev.length ? prev : next;
    });
  }, [segments, segmentOptions]);
  const [catIds, setCatIds] = useState<number[]>(() => idsIn(params.get("category")));
  const [empTypes, setEmpTypes] = useState<string[]>(() => (params.get("type") ?? "").split(",").filter((t) => EMPLOYMENT_TYPES.some((o) => o.id === t)));
  const [search, setSearch] = useState(() => params.get("q") ?? "");
  const [panelOpen, setPanelOpen] = useFiltersPanel("salary-increments");

  useEffect(() => {
    const next = new URLSearchParams();
    const put = (key: string, value: string | undefined) => { if (value) next.set(key, value); };
    put("view", activeView === "workspace" ? undefined : activeView);
    put("status", status.length === 1 && status[0] === "due" ? undefined : status.length ? status.join(",") : "all");
    put("campus", serializeIds(campusIds));
    put("department", serializeIds(deptIds));
    put("category", serializeIds(catIds));
    put("segment", serializeIds(segIds));
    put("type", serializeIds(empTypes));
    put("q", search.trim());
    const qs = next.toString();
    window.history.replaceState(null, "", qs ? `${pathname}?${qs}` : pathname);
  }, [pathname, activeView, status, campusIds, deptIds, catIds, segIds, empTypes, search]);

  const [selected, setSelected] = useState<number[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [mode, setMode] = useState<SalaryIncrementMode>("PERCENTAGE");
  const [value, setValue] = useState("");
  const [effective, setEffective] = useState(today());
  const [notes, setNotes] = useState("");
  const [preview, setPreview] = useState<SalaryIncrementPreview[] | null>(null);

  const load = useCallback(async () => {
    if (!canView) return;
    setLoading(true);
    setLoadError(null);
    const [queue, prefs, campusData, depts, segmentData, analyticsData, scheduledData] = await Promise.allSettled([
      hrService.listSalaryIncrementDue({
        // The API takes one status; both together are narrowed from the full list below.
        status: status.length === 1 ? status[0] : "all",
        campus_ids: campusIds,
        department_ids: deptIds,
        segment_ids: segIds,
        staff_category_ids: catIds,
        employment_types: empTypes,
        search: search || undefined,
      }),
      hrService.getSalaryIncrementSettings(),
      campusesService.list(),
      hrService.listDepartments(),
      hrService.listSegments(),
      hrService.getSalaryIncrementAnalytics(),
      hrService.listScheduledIncrements(),
    ]);
    if (queue.status === "fulfilled") setRows(status.length === 2 ? queue.value.filter((r) => r.status === "DUE" || r.status === "UPCOMING") : queue.value);
    if (prefs.status === "fulfilled") setSettings(prefs.value);
    if (campusData.status === "fulfilled") setCampuses(campusData.value);
    if (depts.status === "fulfilled") setDepartments(depts.value);
    if (segmentData.status === "fulfilled") setSegments(segmentData.value);
    if (analyticsData.status === "fulfilled") setAnalytics(analyticsData.value);
    if (scheduledData.status === "fulfilled") setScheduled(scheduledData.value);
    setScheduledError(scheduledData.status === "rejected" ? extractApiErrorMessage(scheduledData.reason, "Could not load the scheduled increments.") : null);
    if ([queue, prefs, analyticsData].some((r) => r.status === "rejected"))
      setLoadError("Could not load everything on this page. Refresh to try again; if it keeps happening, the matching backend release may not be live yet.");
    if ([campusData, depts, segmentData].some((r) => r.status === "rejected"))
      toast.error("Some employee filters could not be loaded.");
    setLoading(false);
  }, [canView, status, campusIds, deptIds, segIds, catIds, empTypes, search]);

  useEffect(() => {
    const timer = setTimeout(load, 180);
    return () => clearTimeout(timer);
  }, [load]);

  const categoryOptions = useMemo(() => {
    const scoped = deptIds.length ? departments.filter((d) => deptIds.includes(d.id)) : departments;
    const seen = new Map<number, string>();
    scoped.forEach((d) => (d.staff_categories ?? []).forEach((c) => seen.set(c.id, c.name)));
    return [...seen].map(([id, label]) => ({ id, label }));
  }, [departments, deptIds]);

  const campusOptions = campuses.map((c) => ({ id: c.id, label: c.campus_name }));
  const deptOptions = departments.map((d) => ({ id: d.id, label: d.name }));
  const segOptions = segmentOptions.map((s) => ({ id: s.id, label: s.name }));
  const chipsFor = <T extends string | number>(name: string, value: T[], options: FilterOption<T>[], set: (fn: (prev: T[]) => T[]) => void): FilterChip[] =>
    value.map((id) => ({ key: `${name}-${id}`, label: options.find((o) => o.id === id)?.label ?? `${name} ${id}`, onRemove: () => set((prev) => prev.filter((x) => x !== id)) }));
  const chips = [
    ...chipsFor("Status", status, STATUSES, setStatus),
    ...(campusScoped ? [] : chipsFor("Campus", campusIds, campusOptions, setCampusIds)),
    ...chipsFor("Department", deptIds, deptOptions, setDeptIds),
    ...chipsFor("Category", catIds, categoryOptions, setCatIds),
    ...chipsFor("Segment", segIds, segOptions, setSegIds),
    ...chipsFor("Type", empTypes, EMPLOYMENT_TYPES, setEmpTypes),
  ];
  const setGroups = [status, campusScoped ? [] : campusIds, deptIds, catIds, segIds, empTypes].filter((v) => v.length > 0).length;
  const clearFilters = () => {
    setStatus([]);
    setCampusIds([]);
    setDeptIds([]);
    setSegIds([]);
    setCatIds([]);
    setEmpTypes([]);
    setSearch("");
  };

  const payload = () => ({
    employee_ids: selected,
    mode,
    ...(mode === "PERCENTAGE" ? { percentage: Number(value) } : { fixed_amount: Number(value) }),
    effective_from: effective,
    notes: notes || undefined,
  });
  const toggle = (id: number) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const canApply = access.can("apply");
  const selectable = canApply ? rows.filter((r) => r.status !== "MISSING_ANCHOR").map((r) => r.employee_id) : [];
  const allSelected = selectable.length > 0 && selectable.every((id) => selected.includes(id));
  const startsLater = effective > today();
  const previewTotal = useMemo(() => preview?.reduce((sum, r) => sum + (r.increment_amount ?? 0), 0) ?? 0, [preview]);

  async function showPreview() {
    if (!selected.length || !Number(value) || !effective) return toast.error("Choose staff, a positive amount, and effective date.");
    setSaving(true);
    try {
      setPreview(await hrService.previewSalaryIncrement(payload()));
    } catch (err) {
      toast.error(extractApiErrorMessage(err, "Preview failed."));
    } finally {
      setSaving(false);
    }
  }
  async function apply() {
    if (!access.can("apply")) return toast.error("You do not have permission to apply increments.");
    setSaving(true);
    try {
      const result = await hrService.applySalaryIncrement(payload());
      const done = result.scheduled ? "scheduled" : "applied";
      if (result.successes.length) toast.success(`${result.successes.length} increment(s) ${done}.`);
      if (result.failures.length) toast.error(`${result.failures.length} could not be ${done}: ${result.failures[0].error}`);
      setPreview(null);
      setSelected([]);
      await load();
    } catch (err) {
      toast.error(extractApiErrorMessage(err, "Could not save the increments."));
    } finally {
      setSaving(false);
    }
  }
  async function saveSettings() {
    if (!settings) return;
    if (!access.can("settings.edit")) return toast.error("You do not have permission to edit increment settings.");
    setSaving(true);
    try {
      setSettings(await hrService.updateSalaryIncrementSettings({ default_cycle_months: settings.default_cycle_months, upcoming_window_days: settings.upcoming_window_days }));
      toast.success("Cycle settings saved.");
      await load();
    } catch {
      toast.error("Settings must be valid whole numbers.");
    } finally {
      setSaving(false);
    }
  }

  if (!canView) return <p className="text-[13px] text-ink-2">You do not have access to salary increments.</p>;

  const summary = analytics?.summary;
  const failedInPreview = preview?.filter((r) => r.error) ?? [];
  const fine = preview?.filter((r) => !r.error) ?? [];
  const statusFilter = <CheckList options={STATUSES} value={status} onToggle={(id) => setStatus((p) => toggleIn(p, id))} />;

  return (
    <div className="space-y-6 pb-10">
      <PageHeader
        title="Salary Increments"
        subtitle="Choose staff, check the 12-month cost, then confirm."
        tiles={summary && (
          <>
            <StatCard tone="peach" label="Awaiting review" value={summary.due_count.toLocaleString()} sub="employees due or overdue" />
            <StatCard tone="blue" label="Monthly payroll impact" value={money(summary.monthly_payroll_increase)} sub={`${money(summary.annual_payroll_impact)} annualised`} />
            <StatCard label="Average increment" value={`${summary.average_increment_percent}%`} sub={`${money(summary.average_increment_amount)} per month`} />
            <StatCard label="Increments recorded" value={summary.total_increments.toLocaleString()} sub="all-time confirmed changes" />
          </>
        )}
      />

      <Tabs<View>
        value={activeView}
        onChange={setActiveView}
        tabs={[
          { id: "workspace", label: "Bulk workspace" },
          { id: "scheduled", label: "Scheduled", count: scheduled?.length || undefined },
          { id: "history", label: "History & insights" },
        ]}
      />

      {loadError && <Banner tone="warn" title={loadError} />}

      {activeView === "scheduled" ? (
        <ScheduledIncrements rows={scheduled} error={scheduledError} canManage={canApply} onChanged={load} />
      ) : activeView === "history" ? (
        <Panel>
          <div className="px-4 py-3">
            <h2 className="text-[15px] font-semibold text-ink">Past salary increments</h2>
            <p className="text-[12px] text-ink-3">Latest 100 confirmed changes, including the monthly and annual impact.</p>
          </div>
          <div className="overflow-x-auto border-t border-line">
            <table className="w-full min-w-[980px]">
              <thead>
                <tr>
                  <th className={th}>Effective</th><th className={th}>Employee</th><th className={th}>Department</th><th className={th}>Method</th>
                  <th className={thNum}>Monthly change</th><th className={thNum}>Salary after</th><th className={thNum}>12-month impact</th><th className={th}>Applied by</th>
                </tr>
              </thead>
              <tbody>
                {analytics?.records.map((row) => (
                  <tr key={row.id} className={rowCls}>
                    <td className={cx(td, "whitespace-nowrap tabular-nums")}>{row.effective_from ? fmtDate(row.effective_from) : "—"}</td>
                    <td className={td}>{row.employee_name ?? "Unnamed"}<span className="block text-[12px] text-ink-3">{row.employee_code}</span></td>
                    <td className={td}>{row.department ?? "—"}</td>
                    <td className={td}>{row.mode === "PERCENTAGE" ? `${row.percentage}%` : money(row.fixed_amount)}<span className="block text-[12px] text-ink-3">{row.notes ?? "No note"}</span></td>
                    <td className={cx(td, num)}>+{money(row.increment_amount)}<span className="block text-[12px] text-ink-3">{row.increment_percent}%</span></td>
                    <td className={cx(td, num)}>{money(row.new_pay)}</td>
                    <td className={cx(td, num)}>{money(row.annual_impact)}</td>
                    <td className={td}>{row.applied_by ?? "System"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {analytics && !analytics.records.length && <EmptyState icon={TrendingUp} title="No salary increments have been recorded yet." />}
          </div>
        </Panel>
      ) : (
        <FilterLayout
          open={panelOpen}
          onClose={() => setPanelOpen(false)}
          panel={
            <FiltersPanel id="increment-filters" setCount={setGroups} onClear={clearFilters} onClose={() => setPanelOpen(false)}>
              <FilterGroup label="Status" empty="All eligible" set={status.length > 0}>{statusFilter}</FilterGroup>
              {!campusScoped && (
                <FilterGroup label="Campus">
                  <MultiSelect label="Campus" placeholder="Any campus" value={campusIds} options={campusOptions} onToggle={(id) => setCampusIds((p) => toggleIn(p, id))} onClear={() => setCampusIds([])} />
                </FilterGroup>
              )}
              <FilterGroup label="Department">
                <MultiSelect label="Department" placeholder="Any department" value={deptIds} options={deptOptions} onToggle={(id) => setDeptIds((p) => toggleIn(p, id))} onClear={() => setDeptIds([])} />
              </FilterGroup>
              <FilterGroup label="Category">
                <MultiSelect label="Category" placeholder="Any category" value={catIds} options={categoryOptions} onToggle={(id) => setCatIds((p) => toggleIn(p, id))} onClear={() => setCatIds([])} />
              </FilterGroup>
              <FilterGroup label="Segment">
                <MultiSelect label="Segment" placeholder="Any segment" value={segIds} options={segOptions} onToggle={(id) => setSegIds((p) => toggleIn(p, id))} onClear={() => setSegIds([])} />
              </FilterGroup>
              <FilterGroup label="Employment type" empty="Any type" set={empTypes.length > 0}>
                <CheckList options={EMPLOYMENT_TYPES} value={empTypes} onToggle={(id) => setEmpTypes((p) => toggleIn(p, id))} />
              </FilterGroup>
            </FiltersPanel>
          }
        >
          <div className="flex flex-wrap items-center gap-2">
            <SearchPill label="Search employee" placeholder="Search employee" value={search} onChange={setSearch} />
            <FilterPill label="Status" placeholder="All eligible" value={status} options={STATUSES} onToggle={(id) => setStatus((p) => toggleIn(p, id))} onClear={() => setStatus([])} />
            {!campusScoped && <FilterPill label="Campus" placeholder="All campuses" value={campusIds} options={campusOptions} onToggle={(id) => setCampusIds((p) => toggleIn(p, id))} onClear={() => setCampusIds([])} />}
            <FilterPill label="Department" placeholder="All departments" value={deptIds} options={deptOptions} onToggle={(id) => setDeptIds((p) => toggleIn(p, id))} onClear={() => setDeptIds([])} />
            <AllFiltersButton open={panelOpen} count={setGroups} controls="increment-filters" onClick={() => setPanelOpen(!panelOpen)} />
          </div>
          <FilterChips chips={chips} onClearAll={clearFilters} />

          <Panel>
            <div className="overflow-x-auto rounded-xl">
              <table className="w-full min-w-[920px]">
                <thead>
                  <tr>
                    <th className={cx(th, "w-10")}>
                      <Checkbox
                        label="Select everyone listed"
                        checked={allSelected}
                        disabled={!selectable.length}
                        title={canApply ? undefined : "You do not have permission to apply increments"}
                        onChange={() => setSelected((prev) => (allSelected ? prev.filter((id) => !selectable.includes(id)) : [...new Set([...prev, ...selectable])]))}
                      />
                    </th>
                    <th className={th}>Employee</th><th className={th}>Campus</th><th className={th}>Department / category</th>
                    <th className={thNum}>Current pay</th><th className={th}>Next due</th><th className={thNum}>Remaining</th><th className={thNum}>Cycle</th>
                  </tr>
                </thead>
                <tbody>
                  {!loading && rows.map((r) => {
                    const on = selected.includes(r.employee_id);
                    const missing = r.status === "MISSING_ANCHOR";
                    return (
                      <tr key={r.employee_id} className={on ? "bg-brand-tint" : rowCls}>
                        <td className={td}>
                          <Checkbox
                            label={`Select ${r.name ?? "unnamed employee"}`}
                            checked={on}
                            onChange={() => toggle(r.employee_id)}
                            disabled={!canApply || missing}
                            title={!canApply ? "You do not have permission to apply increments" : missing ? "Add a join date first" : undefined}
                          />
                        </td>
                        <td className={td}>{r.name ?? "Unnamed"}<span className="block text-[12px] text-ink-3">{r.employee_code}</span></td>
                        <td className={td}>{r.campus ?? "—"}</td>
                        <td className={td}>{r.department ?? "—"}<span className="block text-[12px] text-ink-3">{[r.segment, r.staff_category].filter(Boolean).join(" · ")}</span></td>
                        <td className={cx(td, num)}>{money(r.monthly_pay)}</td>
                        <td className={cx(td, "whitespace-nowrap")}>
                          {r.next_due_date ? fmtDate(r.next_due_date) : "Missing join date"}
                          {r.scheduled_from && <span className="block text-[12px] font-medium text-ok">Increase scheduled from {fmtDate(r.scheduled_from)}</span>}
                        </td>
                        <td className={cx(td, num, "whitespace-nowrap")}>
                          {r.months_remaining == null ? "—" : r.months_remaining <= 0 ? <span className="font-medium text-bad">{Math.abs(r.months_remaining)} mo overdue</span> : `${r.months_remaining} mo`}
                        </td>
                        <td className={cx(td, num, "whitespace-nowrap")}>{r.cycle_months} mo</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {loading && <p role="status" className="px-4 py-10 text-center text-[13px] text-ink-3">Loading employees…</p>}
              {!loading && !rows.length && (
                <EmptyState title="No employees match these filters." action={(chips.length > 0 || search) && <Button onClick={clearFilters}>Clear filters</Button>} />
              )}
            </div>
          </Panel>

          {settings && access.can("settings.edit") && (
            <Panel>
              <button type="button" aria-expanded={showPolicy} onClick={() => setShowPolicy((v) => !v)} className="flex w-full items-center justify-between rounded-xl px-4 py-3 text-[13px] font-semibold text-ink-2 hover:text-ink">
                Cycle policy
                <ChevronDown className={cx("h-4 w-4 text-ink-3", showPolicy && "rotate-180")} aria-hidden />
              </button>
              {showPolicy && (
                <div className="border-t border-line p-4">
                  <div className="flex flex-wrap items-end gap-3">
                    <div className="w-full sm:w-44">
                      <Field label="Default cycle (months)" htmlFor="policy-cycle">
                        <input id="policy-cycle" className={inputCls} type="number" min="1" max="120" value={settings.default_cycle_months} onChange={(e) => setSettings({ ...settings, default_cycle_months: Number(e.target.value) })} />
                      </Field>
                    </div>
                    <div className="w-full sm:w-44">
                      <Field label="Upcoming window (days)" htmlFor="policy-window">
                        <input id="policy-window" className={inputCls} type="number" min="1" max="365" value={settings.upcoming_window_days} onChange={(e) => setSettings({ ...settings, upcoming_window_days: Number(e.target.value) })} />
                      </Field>
                    </div>
                    <Button variant="primary" disabled={saving} onClick={saveSettings}>Save policy</Button>
                  </div>
                  <p className="mt-2 text-[12px] text-ink-3">Any whole-month cycle from 1–120 (for example 12 or 14).</p>
                </div>
              )}
            </Panel>
          )}

          {canApply && selected.length > 0 && (
            <section aria-label="New increment" className="z-20 rounded-xl border border-line-strong bg-canvas p-4 shadow-float sm:sticky sm:bottom-4">
              <div className="mb-3 flex items-center justify-between gap-3">
                <h2 className="text-[15px] font-semibold text-ink">{selected.length} selected</h2>
                <IconButton icon={X} label="Clear selection" onClick={() => setSelected([])} />
              </div>
              <div className="flex flex-wrap items-start gap-3">
                <div className="w-full sm:w-44">
                  <Field label="Method" htmlFor="bulk-mode">
                    <Select id="bulk-mode" value={mode} onChange={(v) => setMode(v as SalaryIncrementMode)}>
                      <option value="PERCENTAGE">Percentage (%)</option>
                      <option value="FIXED_AMOUNT">Fixed PKR amount</option>
                    </Select>
                  </Field>
                </div>
                <div className="w-full sm:w-44">
                  <Field label={mode === "PERCENTAGE" ? "Increase (%)" : "Increase (PKR per month)"} htmlFor="bulk-value">
                    <AmountInput id="bulk-value" className={inputCls} min="0.01" step="0.01" placeholder={mode === "PERCENTAGE" ? "e.g. 10" : "e.g. 5000"} value={value} onChange={(e) => setValue(e.target.value)} />
                  </Field>
                </div>
                <IncrementStart id="bulk-start" value={effective} onChange={setEffective} inputClass={inputCls} labelClass="w-full text-[12px] font-medium text-ink-2 sm:w-auto" noteClass="text-[12px] text-ink-3" />
                <div className="w-full sm:w-52">
                  <Field label="Notes (optional)" htmlFor="bulk-notes">
                    <input id="bulk-notes" maxLength={500} className={inputCls} value={notes} onChange={(e) => setNotes(e.target.value)} />
                  </Field>
                </div>
                <Button variant="cta" className="sm:mt-[22px]" onClick={showPreview} disabled={saving}>Preview increase</Button>
              </div>
            </section>
          )}
        </FilterLayout>
      )}

      {preview && (
        <Modal
          title="Confirm salary increments"
          subtitle={startsLater ? `Starts on ${fmtDate(effective)}. Salaries stay as they are until then.` : "Starts now. Salaries change as soon as you confirm."}
          onClose={() => { if (!saving) setPreview(null); }}
          closeOnBackdrop={false}
          width={820}
          footer={
            <>
              <span className="mr-auto self-center text-[13px] text-ink-2">Total monthly increase: <strong className="tabular-nums text-ink">{money(previewTotal)}</strong></span>
              <Button onClick={() => setPreview(null)} disabled={saving}>Go back</Button>
              {canApply && <Button variant="primary" onClick={apply} disabled={saving || !fine.length} title={fine.length ? undefined : "None of these can be increased"}>{saving ? "Saving…" : startsLater ? "Confirm and schedule" : "Confirm and apply"}</Button>}
            </>
          }
        >
          {failedInPreview.length > 0 && (
            <div className="mb-4">
              <Banner tone="bad" title={`${failedInPreview.length} will be skipped`}>
                {failedInPreview.map((r) => <p key={r.employee_id}>{r.employee_name ?? rows.find((x) => x.employee_id === r.employee_id)?.name ?? `Employee #${r.employee_id}`}: {r.error}</p>)}
              </Banner>
            </div>
          )}
          {fine.length > 0 && (
            <Panel className="max-h-[50vh] overflow-auto">
              <table className="w-full min-w-[620px]">
                <thead><tr><th className={th}>Employee</th><th className={thNum}>Salary now</th><th className={thNum}>New salary</th><th className={thNum}>Increase per month</th><th className={thNum}>12 months after</th></tr></thead>
                <tbody>
                  {fine.map((r) => (
                    <tr key={r.employee_id} className={rowCls}>
                      <td className={td}>{r.employee_name ?? `Employee #${r.employee_id}`}</td>
                      <td className={cx(td, num)}>{money(r.previous_pay)}</td>
                      <td className={cx(td, num)}><strong className="font-semibold">{money(r.new_pay)}</strong></td>
                      <td className={cx(td, num)}>+{money(r.increment_amount)}</td>
                      <td className={cx(td, num)}>{money(r.annual_pay_after)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Panel>
          )}
        </Modal>
      )}
    </div>
  );
}

export default function SalaryIncrementsPage() {
  return (
    <Suspense fallback={null}>
      <SalaryIncrements />
    </Suspense>
  );
}
