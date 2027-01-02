"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, X } from "lucide-react";
import type { Campus } from "@/lib/campuses.service";
import { hrService } from "@/lib/hr.service";
import { todayPk } from "@/lib/report-url-params";
import { holidayRangeDays, holidayRangeLabel, holidayRangeProblem } from "@/lib/holiday-range";
import { fields, matchingStaff, staffFields, staffLabel, staffSelection, type Field, type Picks } from "@/lib/staff-holidays";
import { ChipMultiSelect } from "@/components/inputs/ChipMultiSelect";
import { Checkbox } from "@/components/ui";

type Props = {
  campuses: Campus[];
  initialCampus: number | null;
  onClose: () => void;
  onSaved: (campus: number, date: string, created: number, skipped: number, vacationJoined: number, publicJoined: number) => void;
};

const input = "mt-1 h-10 w-full rounded-lg border border-zinc-300 bg-white px-3 text-sm font-normal dark:border-zinc-600 dark:bg-zinc-900";
const muted = "text-xs font-normal text-zinc-600 dark:text-zinc-400";

export function StaffHolidayDialog({ campuses, initialCampus, onClose, onSaved }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [roster, setRoster] = useState<Awaited<ReturnType<typeof hrService.staffCalendarTargets>>>();
  const [ids, setIds] = useState(initialCampus ? [initialCampus] : []);
  const [picks, setPicks] = useState<Picks>({});
  const [active, setActive] = useState<Field | null>(null);
  const [search, setSearch] = useState("");
  const [date, setDate] = useState(todayPk);
  const [end, setEnd] = useState(date);
  const [holiday, setHoliday] = useState(true);
  const [vacation, setVacation] = useState(false);
  const [publicHoliday, setPublicHoliday] = useState(false);
  const [description, setDescription] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const modal = dialog.current!;
    modal.showModal();
    let closed = false;
    hrService.staffCalendarTargets().then(data => {
      if (!closed) setRoster(data);
    }).catch(() => {
      if (!closed) setError("Unable to load staff. Close the form and try again.");
    });
    return () => { closed = true; modal.close(); };
  }, []);

  const staff = roster?.staff || [];
  const { matches, targets, payload } = staffSelection(staff, ids, picks, !!roster?.restricted);
  const campusName = (id: number) => campuses.find(c => c.id === id)?.campus_name;
  const to = holiday ? end : date;
  const entries = holidayRangeDays(date, to) * targets;
  const problem = holidayRangeProblem(date, to) || (!ids.length ? "Select at least one campus." :
    !matches.length ? "No active staff match. Change a filter or campus." :
    entries > 5000 ? "This creates " + entries + " entries. Choose fewer dates or staff to stay within 5,000." : "");
  const selections = active ? picks[active] || [] : [];
  const options = new Map<string, string>();
  if (active) {
    const eligible = new Set(matchingStaff(staff, ids, picks, active).map(e => e.id));
    for (const e of staff) {
      const key = String(e[active]);
      if (e[active] == null || (!eligible.has(e.id) && !selections.includes(key))) continue;
      const extra = active === "id" ? campusName(e.campus_id) : active === "staff_category_id" ? e.departments?.name : "";
      const label = staffLabel(e, active) + (extra ? " · " + extra : "");
      if (label.toLowerCase().includes(search.trim().toLowerCase())) options.set(key, label);
    }
  }

  async function save() {
    if (saving || problem || !roster || !description.trim()) return;
    setSaving(true);
    setError("");
    try {
      const { created, skipped, vacation_joined, public_holiday_joined } = await hrService.createStaffCalendarDays({
        ...payload, date, end_date: to, day_type: holiday ? "HOLIDAY" : "WORKDAY", description: description.trim(),
        is_vacation: holiday && vacation,
        is_public_holiday: holiday && publicHoliday,
      });
      const campus = matches.find(e => e.campus_id === initialCampus)?.campus_id ?? matches[0].campus_id;
      onSaved(campus, date, created, skipped, vacation_joined ?? 0, public_holiday_joined ?? 0);
    } catch (err) {
      const message = (err as { response?: { data?: { message?: string } } }).response?.data?.message;
      setError(typeof message === "string" ? message : "Could not confirm the save. Refresh the calendar before retrying.");
      setSaving(false);
    }
  }

  return (
    <dialog ref={dialog} aria-labelledby="staff-title" onCancel={event => { event.preventDefault(); if (!saving) onClose(); }}
      className="m-auto w-[min(42rem,94vw)] rounded-2xl bg-white text-zinc-800 shadow-xl backdrop:bg-zinc-900/40 dark:bg-zinc-900 dark:text-zinc-100">
      <form className="flex max-h-[90dvh] flex-col text-sm" onSubmit={event => { event.preventDefault(); void save(); }}>
        <header className="flex items-center justify-between border-b border-zinc-200 px-5 py-4 dark:border-zinc-700">
          <h2 id="staff-title" className="text-lg font-semibold">{holiday ? "Add staff holiday" : "Add staff working day"}</h2>
          <button type="button" disabled={saving} aria-label="Close" onClick={onClose}><X size={20} /></button>
        </header>
        <div className="min-h-0 overflow-y-auto">
          <fieldset disabled={saving} className="min-w-0 space-y-5 p-5">
            <div className="grid grid-cols-2 gap-3 font-medium sm:grid-cols-3">
              <label className="col-span-2 sm:col-span-1">Type
                <select className={input} value={holiday ? "holiday" : "work"} onChange={e => setHoliday(e.target.value === "holiday")}>
                  <option value="holiday">Holiday / day off</option><option value="work">Working day</option>
                </select>
              </label>
              <label>{holiday ? "From" : "Date"}
                <input className={input} type="date" required value={date} onChange={e => {
                  setDate(e.target.value);
                  if (end === date || end < e.target.value) setEnd(e.target.value);
                }} />
              </label>
              {holiday && <label>To<input className={input} type="date" required min={date} value={end} onChange={e => setEnd(e.target.value)} /></label>}
              <label className="col-span-full">Description
                <input className={input} required maxLength={255} placeholder={holiday ? "e.g. Winter break" : "e.g. Staff training"}
                  value={description} onChange={e => setDescription(e.target.value)} />
              </label>
              {holiday && <label className="col-span-full flex items-start gap-2 font-normal">
                <span className="mt-0.5"><Checkbox checked={vacation} onChange={v => { setVacation(v); if (v) setPublicHoliday(false); }} label="Summer or winter vacation" /></span>
                <span><span className="font-medium">Summer or winter vacation</span><br />
                  <span className={muted}>Staff with under 10 months of service are paid only part of these days. Their own days off, public holidays and days HR marks them in to work are paid in full. Holidays already saved for the same staff in these dates become part of the vacation, except public holidays.</span></span>
              </label>}
              {holiday && <label className="col-span-full flex items-start gap-2 font-normal">
                <span className="mt-0.5"><Checkbox checked={publicHoliday} onChange={v => { setPublicHoliday(v); if (v) setVacation(false); }} label="Public holiday" /></span>
                <span><span className="font-medium">Public holiday</span><br />
                  <span className={muted}>Eid, a national day. Paid in full for everyone, even inside a vacation. Days already saved for the same staff in these dates become public holidays.</span></span>
              </label>}
            </div>
            <ChipMultiSelect label="Campuses" options={campuses.map(c => ({ id: c.id, label: c.campus_name }))}
              selected={ids} onChange={setIds} emptyLabel="Choose one or more campuses" />
            <section className="space-y-2">
              <div className="flex justify-between">
                <h3 className="font-semibold">Staff filters <span className={muted}>(optional)</span></h3>
                {fields.some(f => picks[f]?.length) && <button type="button" className="text-xs underline" onClick={() => { setPicks({}); setActive(null); }}>Clear filters</button>}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {fields.map(f => (
                  <button key={f} type="button" aria-expanded={active === f}
                    className={"flex items-center gap-1 rounded-lg border px-2.5 py-2 text-xs " +
                      (active === f || picks[f]?.length ? "border-primary bg-primary/10 font-bold" : "border-zinc-200 dark:border-zinc-700")}
                    onClick={() => { setSearch(""); setActive(active === f ? null : f); }}>
                    {staffFields[f]}{picks[f]?.length ? " (" + picks[f]!.length + ")" : ""}<ChevronDown size={13} />
                  </button>
                ))}
              </div>
              {active && <div className="rounded-lg border border-zinc-200 p-3 dark:border-zinc-700">
                <div className="flex items-center gap-3">
                  <input type="search" aria-label={"Search " + staffFields[active]} placeholder={active === "id" ? "Search name or staff code" : "Search " + staffFields[active].toLowerCase()}
                    className={input} value={search} onChange={e => setSearch(e.target.value)} onKeyDown={e => { if (e.key === "Enter") e.preventDefault(); }} />
                  <button type="button" onClick={() => setPicks({ ...picks, [active]: [] })}>Clear</button>
                  <button type="button" className="font-semibold" onClick={() => setActive(null)}>Done</button>
                </div>
                <div className="mt-2 max-h-40 overflow-y-auto">
                  {[...options].sort((a, b) => a[1].localeCompare(b[1])).map(([id, label]) => (
                    <label key={id} className="flex items-center gap-2 py-1.5">
                      <input type="checkbox" className="accent-primary" checked={selections.includes(id)}
                        onChange={e => setPicks({ ...picks, [active]: e.target.checked ? [...selections, id] : selections.filter(x => x !== id) })} />
                      {label}
                    </label>
                  ))}
                  {!options.size && <p className={muted}>No matching options. Check the search and other filters.</p>}
                </div>
              </div>}
            </section>
            {roster && ids.length > 0 && <section className="space-y-2 rounded-xl bg-zinc-50 p-3 dark:bg-zinc-800">
              <h3 className="font-semibold">Review staff</h3>
              {ids.map(id => {
                const people = matches.filter(e => e.campus_id === id);
                return <details key={id}>
                  <summary className="cursor-pointer">{campusName(id)} · {people.length || "No matches, skipped"}</summary>
                  <ul className="mt-1 max-h-36 overflow-y-auto pl-4 text-xs">{people.map(e =>
                    <li className="py-1" key={e.id}>{staffLabel(e, "id")} · {e.staff_categories?.name || e.job_title || e.departments?.name}</li>)}</ul>
                </details>;
              })}
              <p className={muted}>{payload.individual ? "Only the listed staff will be selected." : "Applies to the selected groups, including future staff."} Existing entries are kept. Individual overrides and mandatory Saturdays take priority.</p>
            </section>}
          </fieldset>
        </div>
        <footer className="border-t border-zinc-200 p-4 dark:border-zinc-700">
          {error && <p role="alert" className="mb-2 text-rose-700 dark:text-rose-300">{error}</p>}
          <div className="flex flex-wrap items-center justify-end gap-3">
            <div className="mr-auto text-xs" aria-live="polite">{!roster ? (error ? "" : "Loading staff…") : problem ||
              <><strong>{matches.length} staff</strong><br />{holidayRangeLabel(date, to)}</>}</div>
            <button type="button" disabled={saving} onClick={onClose}>Cancel</button>
            <button type="submit" disabled={saving || !roster || !!problem || !description.trim()}
              className="rounded-lg bg-primary px-4 py-2.5 font-semibold text-white disabled:opacity-50">
              {saving ? "Saving…" : holiday ? "Save holiday" : "Save working day"}
            </button>
          </div>
        </footer>
      </form>
    </dialog>
  );
}
