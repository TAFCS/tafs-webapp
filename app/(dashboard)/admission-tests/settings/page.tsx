"use client";

import { Fragment, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ClipboardPen } from "lucide-react";
import toast from "react-hot-toast";
import { Button, EmptyState, buttonCls, PageHeader, Panel, Status, StatusPill, Tabs, cx, num, rowCls, td, th, thNum } from "@/components/ui";
import { useAdmissionTestsAccess } from "@/hooks/use-admission-tests-access";
import { admissionErrMsg, admissionTestsService, type CampusRule, type ClassSetupSummary } from "@/lib/admission-tests.service";
import { CampusRules } from "./_components/campus-rules";
import { OfferLetterSettings } from "./_components/offer-letter";
import { ClassSetupDrawer } from "./_components/class-setup-drawer";

type Tab = "classes" | "campuses" | "offer";

/**
 * TAFSD-749: Admission Tests → Settings. Each class's test (subjects, max
 * marks, syllabus, result mode, pass mark, disciplines) and each campus's test
 * day. Booking (TAFSD-750) reads both. The offer letter's wording (TAFSD-752).
 */
function SettingsPage() {
    const access = useAdmissionTestsAccess();
    const canEdit = access.can("manage_settings");
    const router = useRouter();
    const pathname = usePathname();
    const params = useSearchParams();
    const tabParam = params.get("tab");
    const tab: Tab = tabParam === "campuses" || tabParam === "offer" ? tabParam : "classes";
    const openClass = Number(params.get("class")) || null;

    const [classes, setClasses] = useState<ClassSetupSummary[] | null>(null);
    const [campuses, setCampuses] = useState<CampusRule[] | null>(null);
    const [failed, setFailed] = useState(false);

    const setParams = useCallback(
        (patch: Record<string, string | null>) => {
            const next = new URLSearchParams(params.toString());
            for (const [k, v] of Object.entries(patch)) {
                if (v == null) next.delete(k);
                else next.set(k, v);
            }
            const qs = next.toString();
            router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
        },
        [params, pathname, router],
    );

    const loadClasses = useCallback(async () => {
        try {
            setClasses(await admissionTestsService.listClasses());
            setFailed(false);
        } catch (err) {
            setFailed(true);
            toast.error(admissionErrMsg(err, "Couldn't load the classes"));
        }
    }, []);

    const load = useCallback(async () => {
        try {
            const [c, r] = await Promise.all([admissionTestsService.listClasses(), admissionTestsService.listCampusRules()]);
            setClasses(c);
            setCampuses(r);
            setFailed(false);
        } catch (err) {
            setFailed(true);
            toast.error(admissionErrMsg(err, "Couldn't load the admission test settings"));
        }
    }, []);

    useEffect(() => {
        if (!access.hasTile) return;
        let live = true;
        Promise.all([admissionTestsService.listClasses(), admissionTestsService.listCampusRules()])
            .then(([c, r]) => {
                if (!live) return;
                setClasses(c);
                setCampuses(r);
            })
            .catch((err) => {
                if (!live) return;
                setFailed(true);
                toast.error(admissionErrMsg(err, "Couldn't load the admission test settings"));
            });
        return () => {
            live = false;
        };
    }, [access.hasTile]);

    const groups = useMemo(() => {
        const out: { name: string; rows: ClassSetupSummary[] }[] = [];
        for (const c of classes ?? []) {
            const name = c.segment?.name ?? "No segment";
            const g = out.find((x) => x.name === name);
            if (g) g.rows.push(c);
            else out.push({ name, rows: [c] });
        }
        return out;
    }, [classes]);

    const notSetUp = (classes ?? []).filter((c) => !c.is_set_up).length;
    const missingSyllabus = (classes ?? []).reduce((t, c) => t + (c.setup?.missing_syllabus ?? 0), 0);

    if (!access.hasTile) {
        return (
            <div className="mx-auto max-w-[1200px] space-y-6">
                <PageHeader eyebrow="Student & Profiling / Admission Tests" title="Admission test settings" />
                <EmptyState icon={ClipboardPen} title="You don't have Admission Tests.">
                    Ask an administrator to grant it in People &amp; Access.
                </EmptyState>
            </div>
        );
    }

    return (
        <div className="mx-auto max-w-[1200px] space-y-6">
            <PageHeader
                eyebrow="Student & Profiling / Admission Tests"
                title="Admission test settings"
                subtitle="What each class is tested on, when and where each campus holds its Saturday tests, and what the offer letter says."
                actions={
                    <Link href="/admission-tests" className={buttonCls("secondary")}>
                        Applications
                    </Link>
                }
            />

            <Tabs<Tab>
                tabs={[
                    { id: "classes", label: "Classes", count: classes?.length },
                    { id: "campuses", label: "Campuses", count: campuses?.length },
                    { id: "offer", label: "Offer letter" },
                ]}
                value={tab}
                onChange={(t) => setParams({ tab: t === "classes" ? null : t, class: null })}
            />

            {tab === "offer" ? (
                <OfferLetterSettings canEdit={canEdit} />
            ) : failed && !classes ? (
                <Panel className="px-4 py-6">
                    <p className="text-[13px] text-ink-2">Couldn&apos;t load the admission test settings.</p>
                    <Button className="mt-3" onClick={() => void load()}>
                        Try again
                    </Button>
                </Panel>
            ) : tab === "classes" ? (
                <>
                    {classes && (
                        <div className="flex flex-wrap gap-2">
                            <StatusPill tone={notSetUp ? "highlight" : "ok"}>
                                {notSetUp ? `${notSetUp} of ${classes.length} classes not set up` : `All ${classes.length} classes set up`}
                            </StatusPill>
                            {missingSyllabus > 0 && <StatusPill>{missingSyllabus} subjects without a syllabus</StatusPill>}
                            {!canEdit && <StatusPill>Read only: editing needs “Edit test settings”</StatusPill>}
                        </div>
                    )}
                    <Panel className="overflow-hidden">
                        <div className="overflow-x-auto">
                            <table className="w-full min-w-[760px] border-collapse">
                                <thead>
                                    <tr>
                                        <th className={th}>Class</th>
                                        <th className={th}>Subjects</th>
                                        <th className={thNum}>Total marks</th>
                                        <th className={th}>Result</th>
                                        <th className={th}>Disciplines</th>
                                        <th className={th}>Syllabus</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {!classes &&
                                        [0, 1, 2, 3, 4].map((i) => (
                                            <tr key={i}>
                                                <td colSpan={6} className={td}>
                                                    <div className="h-4 w-2/3 rounded bg-sunken" />
                                                </td>
                                            </tr>
                                        ))}
                                    {classes && classes.length === 0 && (
                                        <tr>
                                            <td colSpan={6} className={cx(td, "text-ink-3")}>
                                                No class in your scope.
                                            </td>
                                        </tr>
                                    )}
                                    {groups.map((g) => (
                                        <Fragment key={g.name}>
                                            <tr>
                                                <td colSpan={6} className="border-b border-line bg-sunken px-3 py-2 text-[12px] font-medium text-ink-3">
                                                    {g.name}
                                                </td>
                                            </tr>
                                            {g.rows.map((c) => (
                                                <tr key={c.class_id} className={cx(rowCls, "cursor-pointer")} onClick={() => setParams({ class: String(c.class_id) })}>
                                                    <td className={td}>
                                                        <button
                                                            type="button"
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                setParams({ class: String(c.class_id) });
                                                            }}
                                                            className="text-left font-medium text-ink hover:text-brand focus:outline-none focus-visible:underline"
                                                        >
                                                            {c.class_code}
                                                        </button>
                                                        {!c.is_set_up && (
                                                            <span className="ml-3">
                                                                <Status tone="warn">Not set up</Status>
                                                            </span>
                                                        )}
                                                    </td>
                                                    <td className={cx(td, "text-ink-2")}>{c.setup?.subject_names.length ? c.setup.subject_names.join(", ") : "—"}</td>
                                                    <td className={cx(td, num)}>{c.setup?.subject_names.length ? c.setup.total_marks : "—"}</td>
                                                    <td className={cx(td, "text-ink-2")}>
                                                        {!c.setup
                                                            ? "—"
                                                            : c.setup.result_mode === "PASS_FAIL"
                                                              ? "Pass or fail"
                                                              : c.setup.pass_mark != null
                                                                ? `Marks, pass ${c.setup.pass_mark}%`
                                                                : "Marks"}
                                                    </td>
                                                    <td className={cx(td, "text-ink-2")}>
                                                        {c.setup?.disciplines.length
                                                            ? c.setup.disciplines.map((d) => (c.setup!.own_discipline_setups.includes(d) ? `${d} (own subjects)` : d)).join(", ")
                                                            : "—"}
                                                    </td>
                                                    <td className={td}>
                                                        {!c.setup?.subject_names.length ? (
                                                            <span className="text-ink-3">—</span>
                                                        ) : c.setup.missing_syllabus ? (
                                                            <Status tone="warn">{c.setup.missing_syllabus} to type</Status>
                                                        ) : (
                                                            <Status tone="ok">Typed</Status>
                                                        )}
                                                    </td>
                                                </tr>
                                            ))}
                                        </Fragment>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </Panel>
                </>
            ) : campuses ? (
                <CampusRules
                    rules={campuses}
                    canEdit={canEdit}
                    onSaved={(r) => setCampuses((list) => (list ?? []).map((x) => (x.campus_id === r.campus_id ? r : x)))}
                />
            ) : (
                <div className="grid grid-cols-1 gap-4 xl:grid-cols-2" aria-label="Loading">
                    {[0, 1].map((i) => (
                        <div key={i} className="h-72 rounded-xl bg-sunken" />
                    ))}
                </div>
            )}

            {openClass && (
                <ClassSetupDrawer key={openClass} classId={openClass} canEdit={canEdit} onClose={() => setParams({ class: null })} onSaved={() => void loadClasses()} />
            )}
        </div>
    );
}

export default function AdmissionTestSettingsPage() {
    return (
        <Suspense fallback={null}>
            <SettingsPage />
        </Suspense>
    );
}
