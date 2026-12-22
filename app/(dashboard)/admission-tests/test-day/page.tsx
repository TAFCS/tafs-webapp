"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CalendarCheck } from "lucide-react";
import toast from "react-hot-toast";
import { Button, EmptyState, FilterPill, PageHeader, Panel, StatusPill, buttonCls, cx, inputBox, toggleIn, type FilterOption } from "@/components/ui";
import { useAdmissionTestsAccess } from "@/hooks/use-admission-tests-access";
import { admissionErrMsg, admissionTestsService, shortDate, type Roster, type RosterRow } from "@/lib/admission-tests.service";
import { RosterGroup } from "./_components/roster-group";

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** Today if it is a Saturday, else the Saturday before: marks are typed in after the test. */
function lastSaturday(): string {
    const d = new Date();
    d.setDate(d.getDate() - ((d.getDay() + 1) % 7));
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/**
 * TAFSD-751: Admission Tests → Test day. Every child booked for the day at the
 * chosen campuses, one table per class (and discipline): absent or present,
 * marks typed straight in, Pass or Fail, and the class offered. A recorded
 * result is locked; changing it needs “Change a recorded result”.
 */
function TestDayPage() {
    const access = useAdmissionTestsAccess();
    const canRecord = access.can("record_results");
    const canOverride = access.can("override");
    const router = useRouter();
    const pathname = usePathname();
    const params = useSearchParams();
    const dateParam = params.get("date") ?? "";
    const date = ISO.test(dateParam) ? dateParam : lastSaturday();
    const campusIds = useMemo(
        () =>
            (params.get("campus") ?? "")
                .split(",")
                .map(Number)
                .filter((n) => Number.isInteger(n) && n > 0),
        [params],
    );
    const campusKey = campusIds.join(",");

    const [roster, setRoster] = useState<{ key: string; data: Roster } | null>(null);
    const [failed, setFailed] = useState<string | null>(null);
    const [campuses, setCampuses] = useState<FilterOption<number>[]>([]);
    const [reload, setReload] = useState(0);
    const key = `${date}|${campusKey}|${reload}`;

    const setParams = useCallback(
        (patch: Record<string, string | null>) => {
            const next = new URLSearchParams(params.toString());
            for (const [k, v] of Object.entries(patch)) {
                if (v) next.set(k, v);
                else next.delete(k);
            }
            const qs = next.toString();
            router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
        },
        [params, pathname, router],
    );

    useEffect(() => {
        if (!canRecord) return;
        let live = true;
        admissionTestsService
            .listCampusRules()
            .then((r) => live && setCampuses(r.map((c) => ({ id: c.campus_id, label: c.campus_name }))))
            .catch(() => undefined);
        return () => {
            live = false;
        };
    }, [canRecord]);

    useEffect(() => {
        if (!canRecord) return;
        let live = true;
        admissionTestsService
            .roster(date, campusKey ? campusKey.split(",").map(Number) : [])
            .then((d) => {
                if (!live) return;
                setFailed(null);
                setRoster({ key, data: d });
            })
            .catch((err) => {
                if (!live) return;
                setFailed(key);
                toast.error(admissionErrMsg(err, "Couldn't load the test day"));
            });
        return () => {
            live = false;
        };
    }, [canRecord, date, campusKey, key]);

    const current = roster?.key === key ? roster.data : null;
    // A row changed on the screen: keep it in place, with what the server now says.
    const replaceRow = (row: RosterRow) =>
        setRoster((r) => (r ? { ...r, data: { ...r.data, rows: r.data.rows.map((x) => (x.id === row.id ? row : x)) } } : r));
    const dropRow = (id: number) => setRoster((r) => (r ? { ...r, data: { ...r.data, rows: r.data.rows.filter((x) => x.id !== id) } } : r));

    const groups = useMemo(() => {
        const out: { key: string; title: string; rows: RosterRow[] }[] = [];
        for (const row of current?.rows ?? []) {
            const k = `${row.class.id}|${row.discipline ?? ""}`;
            const g = out.find((x) => x.key === k);
            if (g) g.rows.push(row);
            else out.push({ key: k, title: `${row.class.code}${row.discipline ? ` · ${row.discipline}` : ""}`, rows: [row] });
        }
        return out;
    }, [current]);

    const counts = useMemo(() => {
        const c: Record<string, number> = {};
        for (const r of current?.rows ?? []) c[r.status] = (c[r.status] ?? 0) + 1;
        return c;
    }, [current]);

    const header = (
        <PageHeader
            eyebrow="Student & Profiling / Admission Tests"
            title="Test day"
            subtitle="Mark who came, type in the marks and record Pass or Fail for every child booked on the day."
            actions={
                <Link href="/admission-tests" className={buttonCls("secondary")}>
                    Applications
                </Link>
            }
        />
    );

    if (!access.hasTile || !canRecord) {
        return (
            <div className="mx-auto max-w-[1200px] space-y-6">
                {header}
                <EmptyState icon={CalendarCheck} title={access.hasTile ? "The test day needs “Record test results”." : "You don't have Admission Tests."}>
                    Ask an administrator to grant it in People &amp; Access.
                </EmptyState>
            </div>
        );
    }

    const offeredOptions = current?.classes ?? [];
    return (
        <div className="mx-auto max-w-[1200px] space-y-6">
            {header}

            <div className="flex flex-wrap items-end gap-3">
                <div>
                    <label htmlFor="td-date" className="mb-1.5 block text-[12px] font-medium text-ink-2">
                        Test date
                    </label>
                    <input id="td-date" type="date" value={date} onChange={(e) => setParams({ date: e.target.value || null })} className={cx(inputBox, "h-9 w-[180px] px-3")} />
                </div>
                <FilterPill
                    label="Campus"
                    value={campusIds}
                    options={campuses}
                    placeholder="Every campus"
                    onToggle={(id) => setParams({ campus: toggleIn(campusIds, id).join(",") || null })}
                    onClear={() => setParams({ campus: null })}
                />
                <span className="pb-2 text-[13px] text-ink-3">{shortDate(date)}</span>
            </div>

            {current && current.rows.length > 0 && (
                <div className="flex flex-wrap gap-2">
                    <StatusPill>{current.rows.length} booked for the day</StatusPill>
                    {counts.BOOKED ? <StatusPill tone="highlight">{counts.BOOKED} to do</StatusPill> : <StatusPill tone="ok">All done</StatusPill>}
                    {counts.ABSENT ? <StatusPill>{counts.ABSENT} absent</StatusPill> : null}
                    {counts.PASSED ? <StatusPill>{counts.PASSED} passed</StatusPill> : null}
                    {counts.FAILED ? <StatusPill>{counts.FAILED} failed</StatusPill> : null}
                    {!canOverride && <StatusPill>Recorded results are locked: changing one needs “Change a recorded result”</StatusPill>}
                </div>
            )}

            {failed === key && !current ? (
                <Panel className="px-4 py-6">
                    <p className="text-[13px] text-ink-2">Couldn&apos;t load the test day.</p>
                    <Button className="mt-3" onClick={() => setReload((r) => r + 1)}>
                        Try again
                    </Button>
                </Panel>
            ) : !current ? (
                <div className="space-y-4" aria-label="Loading">
                    {[0, 1].map((i) => (
                        <div key={i} className="h-48 rounded-xl bg-sunken" />
                    ))}
                </div>
            ) : current.rows.length === 0 ? (
                <EmptyState icon={CalendarCheck} title={`No one is booked for ${shortDate(date)}`}>
                    Pick the Saturday the children were booked for{campusIds.length ? ", or another campus" : ""}.
                </EmptyState>
            ) : (
                <div className="space-y-6">
                    <p className="text-[12px] text-ink-3">Marks save as you leave each box. Enter moves to the next box along the row, then down to the next child.</p>
                    {groups.map((g) => (
                        <RosterGroup key={g.key} title={g.title} rows={g.rows} classes={offeredOptions} canOverride={canOverride} onRow={replaceRow} onGone={dropRow} />
                    ))}
                </div>
            )}
        </div>
    );
}

export default function AdmissionTestDayPage() {
    return (
        <Suspense fallback={null}>
            <TestDayPage />
        </Suspense>
    );
}
