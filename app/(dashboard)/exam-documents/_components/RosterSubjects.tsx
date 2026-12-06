import type { RosterRow } from "@/lib/exam-documents.service";

/**
 * TAFSD-673: an A Level student's subjects on the roster. Their statement of entry
 * lists only these subjects' papers, so a student with none, or with none on this
 * schedule, is flagged here and skipped when documents are issued.
 */
export function RosterSubjects({ row }: { row: RosterRow }) {
  if (!row.subjects) return null;
  return (
    <div className="flex flex-wrap items-center gap-1 mt-1">
      {row.subjects.map((s) => (
        <span
          key={s.code}
          title={`Syllabus ${s.code}`}
          className="text-[10px] font-semibold rounded px-1.5 py-0.5 bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-400"
        >
          {s.name}
        </span>
      ))}
      {row.subject_issue && (
        <span className="text-[10px] font-semibold rounded px-1.5 py-0.5 bg-violet-50 text-violet-700 dark:bg-violet-950/40 dark:text-violet-400">
          {row.subject_issue.reason}
        </span>
      )}
    </div>
  );
}
