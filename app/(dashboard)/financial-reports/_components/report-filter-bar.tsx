"use client";

import { useId, useEffect, useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import { Button, Checkbox, FieldLabel, inputCls, Segmented as SwitchView, Select } from "@/components/ui";
import { choices, ReportToolbar, type ReportToolbarProps } from "@/components/reports/report-toolbar";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { fetchCampuses } from "@/store/slices/campusesSlice";
import api from "@/lib/api";
import { useLockedCampusId, useUserScope } from "@/hooks/use-tile-access";
import {
  STUDENT_FILTER_SCHEMA,
  defaultsOf,
  type StudentFilterValues,
} from "@/lib/report-url-params";
import { generateGraduationYears } from "./report-utils";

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

export function DateField({ label, value, onChange, max, min, type = "date" }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  max?: string;
  min?: string;
  type?: "date" | "month";
}) {
  const id = useId();
  return (
    <div className="min-w-0">
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <input id={id} className={inputCls} type={type} value={value} min={min} max={max} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

export function DateRange({ label, from, to, onChange, type }: {
  label: string;
  from: string;
  to: string;
  type?: "date" | "month";
  onChange: (range: { from: string; to: string }) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex min-w-0 flex-wrap items-end gap-2">
      <DateField label={label + " from"} type={type} value={from} onChange={(v) => onChange({ from: v, to })} />
      <DateField label="To" type={type} value={to} onChange={(v) => onChange({ from, to: v })} />
    </div>
  );
}

/** Long sets of view modes become a select so controls fit a phone. */
export function Segmented<T extends string>({ label, value, options, onChange }: {
  label: string;
  value: T;
  options: ReadonlyArray<{ id: T; label: string }>;
  onChange: (value: T) => void;
}) {
  return (
    <div className="flex min-w-0 max-w-full flex-col gap-1">
      <FieldLabel>{label}</FieldLabel>
      {options.reduce((n, o) => n + o.label.length + 4, 0) > 37
        ? <Select aria-label={label} value={value} onChange={(id) => onChange(id as T)}>
            {options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
          </Select>
        : <SwitchView label={label} value={value} options={options.map((o) => ({ value: o.id, label: o.label }))} onChange={onChange} />}
    </div>
  );
}

export function Toggle({ label, checked, onChange, title }: {
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
  title?: string;
}) {
  return (
    <label title={title} className="inline-flex min-h-9 cursor-pointer items-center gap-2 text-[13px] font-medium text-ink-2">
      <Checkbox checked={checked} onChange={onChange} />
      {label}
    </label>
  );
}

export function ExportButton({ label, onClick, disabled, busy, title, icon: Icon }: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  busy?: boolean;
  title?: string;
  icon?: React.ElementType;
}) {
  return <Button type="button" onClick={onClick} disabled={disabled || busy} title={title ?? (disabled || busy ? "Preparing the report" : undefined)}>
    {Icon && <Icon className="h-4 w-4" />}
    {busy ? "Preparing…" : label}
  </Button>;
}

type Props = Omit<ReportToolbarProps, "page" | "locked"> & {
  values: StudentFilterValues;
  set: (patch: Partial<StudentFilterValues>) => void;
};

export function ReportFilterBar({ values, set, filters, onClear, ...slots }: Props) {
  const page = usePathname().split("/").pop()!;
  const lockedCampusId = useLockedCampusId();
  const { filterOptions } = useUserScope();
  const dispatch = useAppDispatch();
  const campuses = useAppSelector((s) => s.campuses.items);
  const campusesLoading = useAppSelector((s) => s.campuses.isLoading);
  const [segments, setSegments] = useState<SegmentOption[]>([]);
  const campusLocked = lockedCampusId != null;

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
    return filterOptions("classes", Array.from(map, ([id, label]) => ({ id, label })), (o) => o.id);
  }, [allowedCampuses, filterOptions]);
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
  const clearAll = () => {
    const cleared = defaultsOf(STUDENT_FILTER_SCHEMA);
    set(campusLocked ? { ...cleared, campus: [lockedCampusId] } : cleared);
    onClear();
  };
  const shared = [
    ...(!campusLocked ? [choices("Campus", values.campus, allowedCampuses.map((c) => ({ id: c.id, label: c.campus_name })), (campus) => set({ campus }), "All campuses", campusesLoading)] : []),
    choices("Class", values.class, classOptions, (ids) => set({ class: ids }), "All classes"),
    choices("Section", values.section, sectionOptions, (section) => set({ section }), "All sections"),
    choices("Student status", values.student_status, [...STUDENT_STATUS_OPTIONS], (student_status) => set({ student_status }), "All statuses"),
  ];
  const other = [
    choices("Segment", values.segment, filterOptions("segments", segments, (s) => s.id).map((s) => ({ id: s.id, label: s.name, sub: s.code })), (segment) => set({ segment }), "All segments"),
    choices("Fee endowment", values.endowment, YES_NO, (endowment) => set({ endowment }), "Everyone"),
    choices("Complementary", values.complementary, YES_NO, (complementary) => set({ complementary }), "Everyone"),
    choices("Graduated from", values.grad_class, allClassOptions, (grad_class) => set({ grad_class }), "Any class"),
    choices("Graduation year", values.grad_year, graduationYears, (grad_year) => set({ grad_year }), "Any year"),
  ];
  return (
    <ReportToolbar {...slots} page={"finance-" + page}
      locked={campusLocked && <span className="text-[13px] font-semibold text-ink-2">{lockedCampusName}</span>}
      filters={[...shared, ...filters, ...other]} onClear={clearAll} />
  );
}
