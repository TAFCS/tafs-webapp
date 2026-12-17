"use client";

import { useEffect, useMemo, useState } from "react";
import { BookOpen, ChevronDown, Plus, X } from "lucide-react";
import { AssignmentSubjectOptions, EmployeeProfile, SubjectOption, hrService } from "@/lib/hr.service";
import { Campus, OfferedClass, SectionInfo, campusesService } from "@/lib/campuses.service";
import { ChipMultiSelect } from "@/components/inputs/ChipMultiSelect";

/**
 * One row of the editor: a class, the sections picked in it, and the subjects
 * taught in those sections (TAFSD-777). `subject_ids` empty = "All subjects".
 */
export interface ClassSectionRow {
  id: string;
  class_id: number | "";
  section_ids: number[];
  subject_ids: number[];
}

const sortedIds = (ids: number[]) => [...new Set(ids)].sort((a, b) => a - b);

/**
 * Sections of one class that teach the same subjects share a row; a section
 * with different subjects gets a row of its own, so nothing is lost on load.
 */
export function assignmentsToRows(
  assignments: EmployeeProfile["employee_class_section_assignments"],
): ClassSectionRow[] {
  if (!assignments?.length) return [];
  const rows = new Map<string, ClassSectionRow>();
  for (const a of assignments) {
    const subjectIds = sortedIds((a.subjects ?? []).map((s) => s.subject_id));
    const key = `${a.class_id}|${subjectIds.join(",")}`;
    const row = rows.get(key);
    if (row) row.section_ids.push(a.section_id);
    else rows.set(key, { id: crypto.randomUUID(), class_id: a.class_id, section_ids: [a.section_id], subject_ids: subjectIds });
  }
  return [...rows.values()];
}

/** Every row's sections, each carrying the row's subjects ([] = "All subjects"). */
export function rowsToAssignments(rows: ClassSectionRow[]): { class_id: number; section_id: number; subject_ids: number[] }[] {
  const assignments: { class_id: number; section_id: number; subject_ids: number[] }[] = [];
  for (const row of rows) {
    if (!row.class_id) continue;
    for (const sid of row.section_ids) {
      assignments.push({ class_id: Number(row.class_id), section_id: sid, subject_ids: sortedIds(row.subject_ids ?? []) });
    }
  }
  return assignments;
}

/**
 * TAFSD-777: the Subjects choices of each class in the rows (the class's
 * subject tree for the current year, else the catalogue). Fetched once per
 * class as rows are added.
 */
function useAssignmentSubjectOptions(classIds: number[]) {
  const [byClass, setByClass] = useState<Map<number, AssignmentSubjectOptions["classes"][number]>>(new Map());
  const [catalogue, setCatalogue] = useState<SubjectOption[]>([]);
  const [year, setYear] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const missingKey = classIds.filter((id) => !byClass.has(id)).sort((a, b) => a - b).join(",");

  useEffect(() => {
    if (!missingKey) return;
    let cancelled = false;
    hrService
      .getAssignmentSubjectOptions(missingKey.split(",").map(Number))
      .then((res) => {
        if (cancelled) return;
        setFailed(false);
        setYear(res.academic_year);
        setCatalogue(res.catalogue);
        setByClass((prev) => {
          const next = new Map(prev);
          for (const c of res.classes) next.set(c.class_id, c);
          return next;
        });
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => { cancelled = true; };
  }, [missingKey]);

  return { byClass, catalogue, year, failed };
}

export function useClassAssignmentLookups() {
  const [campuses, setCampuses] = useState<Campus[]>([]);
  const [allClasses, setAllClasses] = useState<OfferedClass[]>([]);
  const [allSections, setAllSections] = useState<SectionInfo[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const [campusData, classData, sectionData] = await Promise.all([
          campusesService.list(),
          campusesService.listAllClasses(),
          campusesService.listAllSections(),
        ]);
        if (cancelled) return;
        setCampuses(campusData);
        setAllClasses(classData as unknown as OfferedClass[]);
        setAllSections(sectionData);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  return { campuses, allClasses, allSections, loading };
}

const selectCls =
  "w-full h-11 px-3 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl outline-none focus:ring-2 focus:ring-primary/20 text-sm focus:border-primary transition-colors appearance-none";

interface EditorProps {
  campusId: number | null;
  rows: ClassSectionRow[];
  onRowsChange: (rows: ClassSectionRow[]) => void;
  campuses: Campus[];
  allClasses: OfferedClass[];
  allSections: SectionInfo[];
  showHeader?: boolean;
  compact?: boolean;
}

export function EmployeeClassAssignmentsEditor({
  campusId,
  rows,
  onRowsChange,
  campuses,
  allClasses,
  allSections,
  showHeader = false,
  compact = false,
}: EditorProps) {
  const campusOfferedClasses = useMemo(
    () =>
      campusId != null
        ? (campuses.find((c) => c.id === campusId)?.offered_classes as OfferedClass[] | undefined) ?? []
        : null,
    [campusId, campuses],
  );

  const campusClasses = useMemo(() => {
    if (campusId != null && campusOfferedClasses && campusOfferedClasses.length > 0) {
      const active = campusOfferedClasses.filter((c) => c.is_active);
      if (active.length > 0) return active;
    }
    return allClasses;
  }, [campusId, campusOfferedClasses, allClasses]);

  const campusName = campusId != null
    ? campuses.find((c) => c.id === campusId)?.campus_name
    : null;

  const getSectionsForClass = (classId: number | ""): { id: number; description?: string; name?: string }[] => {
    if (!classId || campusId == null) return [];
    if (campusOfferedClasses && campusOfferedClasses.length > 0) {
      const found = campusOfferedClasses.find((c) => c.id === Number(classId));
      if (found && found.sections && found.sections.length > 0) {
        return found.sections.filter((s) => s.is_active);
      }
    }
    return [];
  };

  const rowClassIds = useMemo(
    () => [...new Set(rows.map((r) => Number(r.class_id)).filter((n) => n > 0))],
    [rows],
  );
  const subjectOptions = useAssignmentSubjectOptions(rowClassIds);

  /** Chips for a row: its class's choices, plus any subject already picked that is not among them. */
  const subjectChipsFor = (row: ClassSectionRow) => {
    const forClass = row.class_id ? subjectOptions.byClass.get(Number(row.class_id)) : undefined;
    const base = forClass?.subjects ?? [];
    const known = new Map([...subjectOptions.catalogue, ...base].map((s) => [s.id, s]));
    const extra = (row.subject_ids ?? [])
      .filter((sid) => !base.some((s) => s.id === sid))
      .map((sid) => known.get(sid) ?? { id: sid, name: `Subject #${sid}`, code: null, is_active: false });
    return {
      source: forClass?.source ?? null,
      options: [...base, ...extra].map((s) => ({
        id: s.id,
        label: s.name,
        hint: base.some((b) => b.id === s.id) ? undefined : "not offered",
      })),
    };
  };

  /** A section already picked in another row of the same class. */
  const sectionTakenBy = (row: ClassSectionRow, sectionId: number) =>
    rows.findIndex((r) => r.id !== row.id && r.class_id === row.class_id && r.section_ids.includes(sectionId));

  const addClassRow = () => {
    onRowsChange([...rows, { id: crypto.randomUUID(), class_id: "", section_ids: [], subject_ids: [] }]);
  };

  const removeClassRow = (id: string) => {
    onRowsChange(rows.filter((r) => r.id !== id));
  };

  const patchClassRow = (id: string, patch: Partial<Pick<ClassSectionRow, "class_id" | "section_ids" | "subject_ids">>) => {
    onRowsChange(rows.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const toggleSection = (rowId: string, sectionId: number) => {
    onRowsChange(
      rows.map((r) => {
        if (r.id !== rowId) return r;
        const already = r.section_ids.includes(sectionId);
        return {
          ...r,
          section_ids: already ? r.section_ids.filter((s) => s !== sectionId) : [...r.section_ids, sectionId],
        };
      }),
    );
  };

  return (
    <div>
      {showHeader && (
        <div className="flex items-center gap-3 pb-4 border-b border-zinc-100 dark:border-zinc-800 mb-6">
          <div className="p-2 bg-primary/10 rounded-xl">
            <BookOpen className="h-5 w-5 text-primary" />
          </div>
          <div>
            <h2 className="text-base font-bold text-zinc-900 dark:text-white">Class–Section Assignments</h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {campusName
                ? `Classes offered at ${campusName}`
                : "Assign this employee to specific classes and sections"}
            </p>
          </div>
        </div>
      )}

      {campusId != null ? (
        <div className={`mb-4 flex items-center gap-2 px-3 py-2 bg-primary/5 border border-primary/15 rounded-xl text-xs text-primary dark:text-primary/80 ${compact ? "text-[11px]" : ""}`}>
          <BookOpen className="h-3.5 w-3.5 flex-shrink-0" />
          <span>
            Showing classes offered at <span className="font-semibold">{campusName}</span>.
            {!compact && " Change the employee campus in Employment to filter differently."}
          </span>
        </div>
      ) : (
        <div className={`mb-4 flex items-center gap-2 px-3 py-2 bg-zinc-50 dark:bg-zinc-900/50 border border-zinc-200 dark:border-zinc-800 rounded-xl text-xs text-zinc-500 ${compact ? "text-[11px]" : ""}`}>
          <BookOpen className="h-3.5 w-3.5 flex-shrink-0" />
          <span>
            {compact
              ? "No campus set — all classes are shown. Set campus in Employment to filter."
              : "Select a campus above to filter classes by campus. All classes are shown when no campus is set."}
          </span>
        </div>
      )}

      <div className="space-y-3">
        {rows.length === 0 && (
          <p className="text-sm text-zinc-400 dark:text-zinc-600 italic py-2">
            No class assignments yet. Click &quot;Add Class&quot; below to assign.
          </p>
        )}
        {rows.map((row, idx) => {
          const rowSections = getSectionsForClass(row.class_id);
          return (
            <div
              key={row.id}
              className={`flex flex-col sm:flex-row gap-3 p-4 bg-zinc-50 dark:bg-zinc-900/50 rounded-2xl border border-zinc-100 dark:border-zinc-800 ${compact ? "p-3" : ""}`}
            >
              <div className="flex-shrink-0 w-6 h-6 rounded-full bg-primary/10 text-primary text-xs font-bold flex items-center justify-center mt-2.5">
                {idx + 1}
              </div>
              <div className="flex-1 min-w-0 space-y-3">
              <div className="flex flex-col sm:flex-row gap-3">
              <div className="flex-1 space-y-1.5">
                <label className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider">Class</label>
                <div className="relative">
                  <select
                    className={selectCls}
                    value={row.class_id}
                    onChange={(e) => {
                      const newClassId = e.target.value ? Number(e.target.value) : "";
                      // Single update: previous double updateClassRow call raced and
                      // kept the old class_id while only clearing sections.
                      patchClassRow(row.id, { class_id: newClassId, section_ids: [], subject_ids: [] });
                    }}
                  >
                    <option value="">-- Select Class --</option>
                    {campusClasses.map((c) => {
                      const label = c.description || (c as any).name || (c as any).class_name || `Class #${c.id}`;
                      const codeStr = c.class_code || (c as any).code ? ` (${c.class_code || (c as any).code})` : "";
                      return (
                        <option key={c.id} value={c.id}>
                          {label}{codeStr}
                        </option>
                      );
                    })}
                  </select>
                  <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-400 pointer-events-none" />
                </div>
              </div>
              <div className="flex-1 space-y-1.5">
                <label className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider">Sections</label>
                <div className="flex flex-wrap gap-1.5 min-h-[44px] p-2 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl">
                  {!row.class_id ? (
                    <span className="text-[11px] text-zinc-400 dark:text-zinc-600 self-center px-1">Select a class first</span>
                  ) : rowSections.length === 0 ? (
                    <span className="text-[11px] text-zinc-400 dark:text-zinc-600 self-center px-1">
                      {campusId == null ? "Select a campus above to view sections" : "No sections available"}
                    </span>
                  ) : (
                    rowSections.map((sec) => {
                      const selected = row.section_ids.includes(sec.id);
                      const secLabel = sec.description || sec.name || (sec as any).section_name || `Section #${sec.id}`;
                      // A (class, section) is saved once, so a section another row
                      // of this class already has can't be picked here too.
                      const takenBy = selected ? -1 : sectionTakenBy(row, sec.id);
                      return (
                        <button
                          key={sec.id}
                          type="button"
                          disabled={takenBy >= 0}
                          title={takenBy >= 0 ? `Already in row ${takenBy + 1}` : undefined}
                          onClick={() => toggleSection(row.id, sec.id)}
                          className={`px-2 py-0.5 rounded-lg text-xs font-semibold transition-all border ${
                            selected
                              ? "bg-primary text-white border-primary"
                              : takenBy >= 0
                                ? "bg-zinc-100 dark:bg-zinc-900 text-zinc-300 dark:text-zinc-600 border-zinc-200 dark:border-zinc-800 cursor-not-allowed"
                                : "bg-white dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-700 hover:border-primary/50"
                          }`}
                        >
                          {secLabel}
                        </button>
                      );
                    })
                  )}
                </div>
                {row.section_ids.length > 0 && (
                  <p className="text-[10px] text-zinc-400">{row.section_ids.length} section(s) selected</p>
                )}
              </div>
              </div>
              {row.class_id ? (() => {
                const chips = subjectChipsFor(row);
                const loading = !chips.source && !subjectOptions.failed;
                return (
                  <div className="space-y-1">
                    <ChipMultiSelect
                      label="Subjects"
                      options={chips.options}
                      selected={row.subject_ids ?? []}
                      onChange={(next) => patchClassRow(row.id, { subject_ids: next })}
                      emptyLabel="All subjects: this teacher counts for every subject of these sections, unless another teacher is picked for a subject."
                      disabled={loading || (subjectOptions.failed && chips.options.length === 0)}
                      disabledHint={subjectOptions.failed ? "Could not load subjects. Saving keeps the subjects already set." : "Loading subjects…"}
                    />
                    {chips.source === "CATALOGUE" && (
                      <p className="text-[10px] text-zinc-400">
                        No {subjectOptions.year ?? "current"} subject tree for this class, so the whole catalogue is shown.
                      </p>
                    )}
                  </div>
                );
              })() : null}
              </div>
              <button
                type="button"
                onClick={() => removeClassRow(row.id)}
                className="flex-shrink-0 p-2 text-zinc-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/20 rounded-xl transition-all self-start mt-6"
                title="Remove this class row"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          );
        })}
        <button
          type="button"
          onClick={addClassRow}
          className="inline-flex items-center gap-2 px-4 py-2 border border-dashed border-zinc-300 dark:border-zinc-700 rounded-xl text-sm font-semibold text-zinc-500 dark:text-zinc-400 hover:border-primary hover:text-primary transition-all"
        >
          <Plus className="h-4 w-4" />
          Add Class
        </button>
      </div>
    </div>
  );
}

interface ReadProps {
  assignments: EmployeeProfile["employee_class_section_assignments"];
}

export function EmployeeClassAssignmentsRead({ assignments }: ReadProps) {
  // One line per class and subject set (TAFSD-777), so sections teaching
  // different subjects show apart.
  const assignmentsByClass = new Map<string, { cls: string; subjects: string[]; sections: string[] }>();
  if (assignments) {
    for (const a of assignments) {
      const cls = a.classes ? `${a.classes.description} (${a.classes.class_code})` : `Class #${a.class_id}`;
      const subjects = (a.subjects ?? [])
        .map((s) => s.subjects?.name ?? `Subject #${s.subject_id}`)
        .sort((x, y) => x.localeCompare(y));
      const key = `${cls}|${subjects.join(",")}`;
      const sec = a.sections?.description || `Section #${a.section_id}`;
      if (!assignmentsByClass.has(key)) assignmentsByClass.set(key, { cls, subjects, sections: [] });
      assignmentsByClass.get(key)!.sections.push(sec);
    }
  }

  if (assignmentsByClass.size === 0) {
    return (
      <div className="text-center py-8">
        <BookOpen className="h-8 w-8 text-zinc-300 mx-auto mb-3" />
        <p className="text-sm font-semibold text-zinc-500">No class or section assignments</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {[...assignmentsByClass.entries()].map(([key, { cls, subjects, sections }]) => (
        <div
          key={key}
          className="flex items-center justify-between gap-3 p-3 bg-zinc-50 dark:bg-zinc-900/50 rounded-xl border border-zinc-100 dark:border-zinc-800"
        >
          <div className="min-w-0">
            <span className="text-sm font-bold text-zinc-700 dark:text-zinc-300">{cls}</span>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
              {subjects.length ? subjects.join(", ") : "All subjects"}
            </p>
          </div>
          <div className="flex gap-1.5 flex-wrap justify-end">
            {sections.map((s) => (
              <span key={s} className="px-2 py-0.5 rounded-lg text-xs font-semibold bg-primary/10 text-primary">
                {s}
              </span>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
