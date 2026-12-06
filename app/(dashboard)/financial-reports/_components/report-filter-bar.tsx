"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  Building2, CalendarRange, CheckCircle2, ChevronDown, Gift, GraduationCap, HeartHandshake, Layers,
  LayoutGrid, School, X,
} from "lucide-react";
import { FilterDropdown } from "@/components/filters/FilterDropdown";
import { toggleId } from "@/components/filters/filter-params";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { fetchCampuses } from "@/store/slices/campusesSlice";
import api from "@/lib/api";
import { useLockedCampusId, useUserScope } from "@/hooks/use-tile-access";
import {
  MORE_FILTER_KEYS,
  STUDENT_FILTER_SCHEMA,
  anySet,
  defaultsOf,
  type StudentFilterValues,
} from "@/lib/report-url-params";
import { generateGraduationYears } from "./report-utils";

/**
 * TAFSD-674: the one filter layout every Financial Reports tab uses.
 *
 *   Period  — labelled by what the dates mean on that tab
 *   Who     — campus, class, section, student status (+ the tab's own)
 *   More    — the rarely used student filters, folded away
 *   Show    — views, grouping, layout
 *   Export  — the tab's export buttons
 *
 * Every value lives in the URL (see use-report-url-state). Plain styling: no
 * colour on filters.
 */

export const STUDENT_STATUS_OPTIONS = [
  { id: "ENROLLED", label: "Enrolled" },
  { id: "QUICK_ADMISSION", label: "Quick Admission" },
  { id: "SOFT_ADMISSION", label: "Soft Admission" },
  { id: "LEFT", label: "Left" },
  { id: "GRADUATED", label: "Graduated" },
  { id: "EXPELLED", label: "Expelled" },
] as const;

const YES_NO = [
  { id: "yes", label: "Yes" },
  { id: "no", label: "No" },
];

type SegmentOption = { id: number; code: string; name: string; display_order: number };

const labelCls = "text-[10px] font-black uppercase tracking-[0.18em] text-zinc-400";

/** The card the rows sit in, for a tab with its own filters (UBL). */
export function FilterCard({ children }: { children: ReactNode }) {
  return (
    <div className="bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-[24px] p-5 divide-y divide-zinc-100 dark:divide-zinc-900">
      {children}
    </div>
  );
}

/** One labelled row: Period, Who, More, Show or Export. */
export function FilterRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:gap-4 py-3 first:pt-0 last:pb-0">
      <div className={`${labelCls} sm:w-16 sm:shrink-0 sm:pt-[18px]`}>{label}</div>
      <div className="flex flex-1 flex-wrap items-end gap-3 min-w-0">{children}</div>
    </div>
  );
}

/** A date input with its label above, the same height as the dropdowns. */
export function DateField({
  label,
  value,
  onChange,
  max,
  min,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  max?: string;
  min?: string;
}) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className={`${labelCls} ml-1`}>{label}</span>
      <input
        type="date"
        value={value}
        min={min}
        max={max}
        onChange={(e) => onChange(e.target.value)}
        className="h-11 px-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-sm font-semibold text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-400"
      />
    </label>
  );
}

/** "Fee months from … to …" — the two ends of a period. */
export function DateRange({
  label,
  from,
  to,
  onChange,
}: {
  label: string;
  from: string;
  to: string;
  onChange: (range: { from: string; to: string }) => void;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-bold text-zinc-700 dark:text-zinc-200 ml-1">{label}</span>
      <div className="flex flex-wrap items-end gap-2">
        <DateField label="From" value={from} onChange={(v) => onChange({ from: v, to })} />
        <DateField label="To" value={to} onChange={(v) => onChange({ from, to: v })} />
      </div>
    </div>
  );
}

/** One choice out of a few — a plain segmented control for display options. */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: ReadonlyArray<{ id: T; label: string }>;
  onChange: (value: T) => void;
}) {
  return (
    <div className="flex flex-col gap-1.5 max-w-full">
      <span className={`${labelCls} ml-1`}>{label}</span>
      <div className="flex flex-wrap gap-1 p-1 rounded-xl bg-zinc-100 dark:bg-zinc-900">
        {options.map((option) => (
          <button
            key={option.id}
            type="button"
            onClick={() => onChange(option.id)}
            aria-pressed={value === option.id}
            className={`h-9 px-3 rounded-lg text-xs font-bold transition-colors ${
              value === option.id
                ? "bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-50 shadow-sm"
                : "text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** A plain checkbox for an on/off display option. */
export function Toggle({
  label,
  checked,
  onChange,
  title,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  title?: string;
}) {
  return (
    <label
      title={title}
      className="flex items-center gap-2 h-11 px-3 rounded-xl border border-zinc-200 dark:border-zinc-800 text-xs font-bold text-zinc-700 dark:text-zinc-200 cursor-pointer select-none"
    >
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-4 w-4 accent-zinc-700"
      />
      {label}
    </label>
  );
}

/** Plain export button; `busy` shows a spinner label. */
export function ExportButton({
  label,
  onClick,
  disabled,
  busy,
  title,
  icon: Icon,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  busy?: boolean;
  title?: string;
  icon?: React.ElementType;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      className="flex items-center gap-1.5 h-11 px-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-xs font-bold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors disabled:opacity-50"
    >
      {Icon && <Icon className="h-4 w-4 text-zinc-400" />}
      {busy ? "Preparing…" : label}
    </button>
  );
}

type Props = {
  /** The page's URL state; must include the student filter keys. */
  values: StudentFilterValues;
  set: (patch: Partial<StudentFilterValues>) => void;
  /** Dates, labelled by what they mean on this tab. Omit for tabs with no period. */
  period?: ReactNode;
  /** The tab's own "who" filters, after student status. */
  who?: ReactNode;
  /** The tab's own rarely used filters, under More. */
  more?: ReactNode;
  /** Whether any of the tab's own More filters is set (opens More). */
  moreActive?: boolean;
  /** Whether any of the tab's own Who filters is set (shows Clear filters). */
  whoActive?: boolean;
  /** Views, grouping, layout. */
  show?: ReactNode;
  /** Export buttons. */
  exportSlot?: ReactNode;
  /** Clears the tab's own filters too (Who + More). */
  onClear?: () => void;
  /** Hide the student filters a tab can't use. */
  hide?: ReadonlyArray<keyof StudentFilterValues>;
};

export function ReportFilterBar({
  values,
  set,
  period,
  who,
  more,
  moreActive = false,
  whoActive = false,
  show,
  exportSlot,
  onClear,
  hide = [],
}: Props) {
  const lockedCampusId = useLockedCampusId();
  const { filterOptions } = useUserScope();
  const dispatch = useAppDispatch();
  const campuses = useAppSelector((s) => s.campuses.items);
  const campusesLoading = useAppSelector((s) => s.campuses.isLoading);
  const [segments, setSegments] = useState<SegmentOption[]>([]);
  const campusLocked = lockedCampusId != null;

  const studentMoreActive = anySet(STUDENT_FILTER_SCHEMA, values, MORE_FILTER_KEYS);
  // A quick report or a shared link that sets a More filter keeps More open.
  const [moreToggled, setMoreOpen] = useState(false);
  const moreOpen = moreToggled || studentMoreActive || moreActive;

  useEffect(() => {
    if (campuses.length === 0) dispatch(fetchCampuses());
  }, [campuses.length, dispatch]);

  useEffect(() => {
    api
      .get("/v1/financial-reports/filter-options")
      .then(({ data }) => {
        const list = (data?.data?.segments ?? []) as SegmentOption[];
        setSegments([...list].sort((a, b) => a.display_order - b.display_order));
      })
      .catch(() => setSegments([]));
  }, []);

  // A campus-locked user always sees their own campus.
  useEffect(() => {
    if (lockedCampusId == null) return;
    if (values.campus.length !== 1 || values.campus[0] !== lockedCampusId) set({ campus: [lockedCampusId] });
  }, [lockedCampusId, values.campus, set]);

  const allowedCampuses = useMemo(
    () => filterOptions("campuses", campuses, (c) => c.id),
    [filterOptions, campuses],
  );
  const scopedCampuses = useMemo(
    () => (values.campus.length ? allowedCampuses.filter((c) => values.campus.includes(c.id)) : allowedCampuses),
    [allowedCampuses, values.campus],
  );
  const classOptions = useMemo(() => {
    const map = new Map<number, string>();
    for (const campus of scopedCampuses) for (const cls of campus.offered_classes ?? []) map.set(cls.id, cls.description);
    return filterOptions("classes", Array.from(map, ([id, label]) => ({ id, label })), (o) => o.id);
  }, [scopedCampuses, filterOptions]);
  const allClassOptions = useMemo(() => {
    const map = new Map<number, string>();
    for (const campus of allowedCampuses) for (const cls of campus.offered_classes ?? []) map.set(cls.id, cls.description);
    return Array.from(map, ([id, label]) => ({ id, label }));
  }, [allowedCampuses]);
  const sectionOptions = useMemo(() => {
    const map = new Map<number, string>();
    for (const campus of scopedCampuses) {
      for (const cls of campus.offered_classes ?? []) {
        if (values.class.length && !values.class.includes(cls.id)) continue;
        for (const section of cls.sections ?? []) map.set(section.id, section.description);
      }
    }
    return filterOptions("sections", Array.from(map, ([id, label]) => ({ id, label })), (o) => o.id);
  }, [scopedCampuses, values.class, filterOptions]);

  // Drop a class / section the campus choice no longer offers.
  useEffect(() => {
    if (classOptions.length === 0) return;
    const valid = new Set(classOptions.map((c) => c.id));
    const next = values.class.filter((id) => valid.has(id));
    if (next.length !== values.class.length) set({ class: next });
  }, [classOptions, values.class, set]);
  useEffect(() => {
    if (sectionOptions.length === 0) return;
    const valid = new Set(sectionOptions.map((s) => s.id));
    const next = values.section.filter((id) => valid.has(id));
    if (next.length !== values.section.length) set({ section: next });
  }, [sectionOptions, values.section, set]);

  const graduationYears = useMemo(
    () => generateGraduationYears().map((y) => ({ id: y, label: y.replace("-", "–") })),
    [],
  );
  const lockedCampusName = campuses.find((c) => c.id === lockedCampusId)?.campus_name || "Your campus";
  const shown = (key: keyof StudentFilterValues) => !hide.includes(key);

  const clearAll = () => {
    const cleared = defaultsOf(STUDENT_FILTER_SCHEMA);
    set(campusLocked ? { ...cleared, campus: [lockedCampusId!] } : cleared);
    onClear?.();
  };
  const anyWho =
    anySet(STUDENT_FILTER_SCHEMA, values, ["class", "section", "student_status", ...MORE_FILTER_KEYS]) ||
    (!campusLocked && values.campus.length > 0) ||
    moreActive ||
    whoActive;

  const ids = <K extends "campus" | "class" | "section" | "segment" | "grad_class">(key: K) => ({
    value: values[key],
    onToggle: (id: number) => set({ [key]: toggleId(values[key], id) } as Partial<StudentFilterValues>),
    onSetValue: (next: number[]) => set({ [key]: next } as Partial<StudentFilterValues>),
    onClear: () => set({ [key]: [] } as Partial<StudentFilterValues>),
  });
  const list = <K extends "student_status" | "endowment" | "complementary" | "grad_year">(key: K) => ({
    value: values[key] as string[],
    onToggle: (id: string) => set({ [key]: toggleId(values[key] as string[], id) } as Partial<StudentFilterValues>),
    onSetValue: (next: string[]) => set({ [key]: next } as Partial<StudentFilterValues>),
    onClear: () => set({ [key]: [] } as Partial<StudentFilterValues>),
  });

  return (
    <FilterCard>
      {period && <FilterRow label="Period">{period}</FilterRow>}

      <FilterRow label="Who">
        {campusLocked ? (
          <div className="flex items-center gap-2 h-11 px-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-sm font-bold text-zinc-600 dark:text-zinc-300 min-w-[200px]">
            <Building2 className="h-4 w-4 text-zinc-400" />
            {lockedCampusName}
          </div>
        ) : (
          shown("campus") && (
            <div className="min-w-[200px]">
              <FilterDropdown
                label="Campus"
                icon={Building2}
                options={allowedCampuses.map((c) => ({ id: c.id, label: c.campus_name }))}
                loading={campusesLoading}
                placeholder="All campuses"
                {...ids("campus")}
              />
            </div>
          )
        )}
        {shown("class") && (
          <div className="min-w-[180px]">
            <FilterDropdown label="Class" icon={GraduationCap} options={classOptions} placeholder="All classes" {...ids("class")} />
          </div>
        )}
        {shown("section") && (
          <div className="min-w-[170px]">
            <FilterDropdown label="Section" icon={LayoutGrid} options={sectionOptions} placeholder="All sections" {...ids("section")} />
          </div>
        )}
        {shown("student_status") && (
          <div className="min-w-[190px]">
            <FilterDropdown
              label="Student status"
              icon={CheckCircle2}
              options={[...STUDENT_STATUS_OPTIONS]}
              placeholder="All statuses"
              {...list("student_status")}
            />
          </div>
        )}
        {who}
        <button
          type="button"
          onClick={() => setMoreOpen((o) => !o)}
          aria-expanded={moreOpen}
          className="flex items-center gap-1.5 h-11 px-3 rounded-xl text-xs font-bold text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-900"
        >
          More
          <ChevronDown className={`h-4 w-4 transition-transform ${moreOpen ? "rotate-180" : ""}`} />
        </button>
        {anyWho && (
          <button
            type="button"
            onClick={clearAll}
            className="flex items-center gap-1.5 h-11 px-3 rounded-xl text-xs font-bold text-zinc-500 hover:text-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-900 dark:hover:text-zinc-200"
          >
            <X className="h-4 w-4" />
            Clear filters
          </button>
        )}
      </FilterRow>

      {moreOpen && (
        <FilterRow label="More">
          {shown("segment") && (
            <div className="min-w-[190px]">
              <FilterDropdown
                label="Segment"
                icon={Layers}
                options={filterOptions("segments", segments, (s) => s.id).map((s) => ({ id: s.id, label: s.name, sub: s.code }))}
                placeholder="All segments"
                {...ids("segment")}
              />
            </div>
          )}
          {shown("endowment") && (
            <div className="min-w-[170px]">
              <FilterDropdown label="Fee endowment" icon={Gift} options={YES_NO} placeholder="Everyone" {...list("endowment")} />
            </div>
          )}
          {shown("complementary") && (
            <div className="min-w-[170px]">
              <FilterDropdown label="Complementary" icon={HeartHandshake} options={YES_NO} placeholder="Everyone" {...list("complementary")} />
            </div>
          )}
          {shown("grad_class") && (
            <div className="min-w-[190px]">
              <FilterDropdown label="Graduated from" icon={School} options={allClassOptions} placeholder="Any class" {...ids("grad_class")} />
            </div>
          )}
          {shown("grad_year") && (
            <div className="min-w-[190px]">
              <FilterDropdown label="Graduation year" icon={CalendarRange} options={graduationYears} placeholder="Any year" {...list("grad_year")} />
            </div>
          )}
          {more}
        </FilterRow>
      )}

      {show && <FilterRow label="Show">{show}</FilterRow>}
      {exportSlot && <FilterRow label="Export">{exportSlot}</FilterRow>}
    </FilterCard>
  );
}
