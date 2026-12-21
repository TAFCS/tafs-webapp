"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarDays, ClipboardPen, Loader2, Users } from "lucide-react";
import toast from "react-hot-toast";
import { Banner, Block, Button, EmptyState, Field, PageHeader, Panel, Segmented, Select, Status, Tag, buttonCls, cx, inputCls } from "@/components/ui";
import { useAdmissionTestsAccess } from "@/hooks/use-admission-tests-access";
import {
    admissionErrMsg,
    admissionTestsService,
    clock12,
    openPdf,
    shortDate,
    type BookingOptions,
    type DateSuggestion,
    type DuplicateRow,
} from "@/lib/admission-tests.service";
import { PhotoCapture } from "../_components/photo-capture";
import { ApplicationStatusWord } from "../_components/application-status";

type Draft = {
    full_name: string;
    dob: string;
    gender: "" | "Male" | "Female";
    parent_name: string;
    parent_phone: string;
    origin: "national" | "overseas";
    campus_id: string;
    class_id: string;
    discipline: string;
    session: string;
    test_date: string;
};

const EMPTY: Draft = {
    full_name: "",
    dob: "",
    gender: "",
    parent_name: "",
    parent_phone: "",
    origin: "national",
    campus_id: "",
    class_id: "",
    discipline: "",
    session: "",
    test_date: "",
};

/** This session and the next: "2026-2027" → ["2026-2027", "2027-2028"]. */
function sessionsFrom(current: string): string[] {
    const m = /^(\d{4})-(\d{4})$/.exec(current);
    if (!m) return [current];
    const y = Number(m[1]);
    return [current, `${y + 1}-${y + 2}`];
}

const phoneDigits = (p: string) => p.replace(/\D/g, "").length;

/**
 * TAFSD-750: Admission Tests → New booking. The child, the parent, the class
 * and campus, the suggested Saturday and the photo. Saving gives the AT number
 * and opens the test slip.
 */
export default function BookAdmissionTestPage() {
    const access = useAdmissionTestsAccess();
    const canBook = access.can("book");
    const router = useRouter();
    const [options, setOptions] = useState<BookingOptions | null>(null);
    const [failed, setFailed] = useState(false);
    const [d, setD] = useState<Draft>(EMPTY);
    const [photo, setPhoto] = useState<Blob | null>(null);
    // Each answer is kept with the campus (and date) it was for, so a stale one is never shown.
    const [suggested, setSuggested] = useState<{ campusId: number; data: DateSuggestion } | null>(null);
    const [checkedFor, setCheckedFor] = useState<{ campusId: number; data: DateSuggestion["checked"] } | null>(null);
    const [dateTouched, setDateTouched] = useState(false);
    const [found, setFound] = useState<{ key: string; rows: DuplicateRow[] } | null>(null);
    const [retakeId, setRetakeOf] = useState<number | null>(null);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));

    const load = useCallback(
        () =>
            admissionTestsService
                .bookingOptions()
                .then((o) => {
                    setFailed(false);
                    setOptions(o);
                    // One campus in scope: it is the campus.
                    if (o.campuses.length === 1) setD((x) => ({ ...x, campus_id: String(o.campuses[0].id) }));
                })
                .catch((err) => {
                    setFailed(true);
                    toast.error(admissionErrMsg(err, "Couldn't load the booking form"));
                }),
        [],
    );
    useEffect(() => {
        if (canBook) void load();
    }, [canBook, load]);

    const campus = options?.campuses.find((c) => String(c.id) === d.campus_id) ?? null;
    const classes = useMemo(() => (options?.classes ?? []).filter((c) => !campus || c.campus_ids.includes(campus.id)), [options, campus]);
    // A class picked for one campus may not be offered at the next: then none is picked.
    const cls = classes.find((c) => String(c.id) === d.class_id) ?? null;
    const sessions = cls ? sessionsFrom(cls.current_session) : [];
    // The class's current session unless staff picked the next one.
    const session = cls ? (sessions.includes(d.session) ? d.session : cls.current_session) : "";

    // The suggested Saturday for the campus; it fills the date.
    const campusId = campus?.id ?? null;
    useEffect(() => {
        if (!campusId) return;
        let live = true;
        admissionTestsService
            .suggestDate(campusId)
            .then((s) => {
                if (!live) return;
                setSuggested({ campusId, data: s });
                setDateTouched(false);
                setD((x) => ({ ...x, test_date: s.suggested ?? "" }));
            })
            .catch((err) => live && toast.error(admissionErrMsg(err, "Couldn't work out the test date")));
        return () => {
            live = false;
        };
    }, [campusId]);
    const suggestion = campusId && suggested?.campusId === campusId ? suggested.data : null;

    // Warnings for a date staff picked themselves.
    useEffect(() => {
        if (!campusId || !dateTouched || !d.test_date) return;
        let live = true;
        const t = setTimeout(() => {
            admissionTestsService
                .suggestDate(campusId, d.test_date)
                .then((s) => live && setCheckedFor({ campusId, data: s.checked }))
                .catch(() => undefined);
        }, 250);
        return () => {
            live = false;
            clearTimeout(t);
        };
    }, [campusId, d.test_date, dateTouched]);
    const checked = dateTouched && checkedFor?.campusId === campusId && checkedFor.data?.date === d.test_date ? checkedFor.data : null;

    // The duplicate warning: name + date of birth, or the parent's phone.
    const dupName = d.full_name.trim();
    const byName = dupName.length >= 3 && !!d.dob;
    const byPhone = phoneDigits(d.parent_phone) >= 10;
    const dupeKey = `${byName ? `${dupName.toLowerCase()}|${d.dob}` : ""}|${byPhone ? d.parent_phone.replace(/\D/g, "") : ""}`;
    useEffect(() => {
        if (!byName && !byPhone) return;
        let live = true;
        const t = setTimeout(() => {
            admissionTestsService
                .duplicates({ ...(byName ? { full_name: dupName, dob: d.dob } : {}), ...(byPhone ? { parent_phone: d.parent_phone } : {}) })
                .then((rows) => live && setFound({ key: dupeKey, rows }))
                .catch(() => undefined);
        }, 450);
        return () => {
            live = false;
            clearTimeout(t);
        };
    }, [dupeKey, byName, byPhone, dupName, d.dob, d.parent_phone]);
    const dupes = (byName || byPhone) && found?.key === dupeKey ? found.rows : [];
    // A retake link to an application no longer listed is dropped.
    const retakeOf = retakeId && dupes.some((x) => x.id === retakeId) ? retakeId : null;

    const problem = (() => {
        if (!d.full_name.trim()) return "Type the child's name.";
        if (!d.dob) return "Enter the date of birth.";
        if (options && d.dob >= options.today) return "The date of birth must be before today.";
        if (!d.gender) return "Pick the gender.";
        if (!d.parent_name.trim()) return "Type the parent's name.";
        if (phoneDigits(d.parent_phone) < 7) return "Type the parent's phone, e.g. 0300 1234567.";
        if (!campus) return "Pick the campus.";
        if (!cls) return "Pick the class applied for.";
        if (!cls.is_set_up) return `${cls.code} has no admission test set up yet.`;
        if (cls.disciplines.length && !d.discipline) return "Pick the discipline.";
        if (!session) return "Pick the academic year.";
        if (!d.test_date) return "Pick the test date.";
        if (options && d.test_date < options.today) return "The test date has passed.";
        return null;
    })();

    const save = async () => {
        if (problem) {
            setError(problem);
            return;
        }
        setError(null);
        setSaving(true);
        // Opened inside the click, so the browser lets it through; the slip loads into it after saving.
        const tab = window.open("", "_blank");
        try {
            const app = await admissionTestsService.createApplication({
                session,
                campus_id: campus!.id,
                class_id: cls!.id,
                discipline: cls!.disciplines.length ? d.discipline : null,
                full_name: d.full_name.trim(),
                dob: d.dob,
                gender: d.gender as "Male" | "Female",
                parent_name: d.parent_name.trim(),
                parent_phone: d.parent_phone.trim(),
                is_overseas: d.origin === "overseas",
                test_date: d.test_date,
                previous_application_id: retakeOf,
            });
            let photoNote = "";
            if (photo) {
                try {
                    await admissionTestsService.uploadPhoto(app.id, photo);
                } catch (err) {
                    photoNote = ` The photo didn't upload (${admissionErrMsg(err, "upload failed")}); add it from the application.`;
                }
            }
            toast.success(`Booked ${app.app_no}.${photoNote}`, { duration: photoNote ? 8000 : 4000 });
            try {
                await openPdf(() => admissionTestsService.slip(app.id), `admission-test-slip-${app.app_no}.pdf`, tab);
            } catch {
                toast.error("Booked, but the slip didn't open. Print it from the application.");
            }
            router.push(`/admission-tests?app=${app.id}`);
        } catch (err) {
            tab?.close();
            setError(admissionErrMsg(err, "Couldn't save the booking"));
            setSaving(false);
        }
    };

    const header = (
        <PageHeader
            eyebrow="Student & Profiling / Admission Tests"
            title="New booking"
            subtitle="Book a child for a Saturday admission test. Saving gives the application number and opens the test slip to print."
            actions={
                <Link href="/admission-tests" className={buttonCls("secondary")}>
                    Back to applications
                </Link>
            }
        />
    );

    if (!access.hasTile || !canBook) {
        return (
            <div className="mx-auto max-w-[720px] space-y-6">
                {header}
                <EmptyState icon={ClipboardPen} title={access.hasTile ? "Booking needs “Book a test”." : "You don't have Admission Tests."}>
                    Ask an administrator to grant it in People &amp; Access.
                </EmptyState>
            </div>
        );
    }

    if (!options) {
        return (
            <div className="mx-auto max-w-[720px] space-y-6">
                {header}
                {failed ? (
                    <Panel className="px-4 py-6">
                        <p className="text-[13px] text-ink-2">Couldn&apos;t load the booking form.</p>
                        <Button className="mt-3" onClick={() => void load()}>
                            Try again
                        </Button>
                    </Panel>
                ) : (
                    <div className="space-y-4" aria-label="Loading">
                        {[0, 1, 2].map((i) => (
                            <div key={i} className="h-40 rounded-xl bg-sunken" />
                        ))}
                    </div>
                )}
            </div>
        );
    }

    const notSetUp = classes.filter((c) => !c.is_set_up).length;
    const classOffered = (campusValue: string, classValue: string) => !classValue || options.classes.some((c) => String(c.id) === classValue && c.campus_ids.includes(Number(campusValue)));
    return (
        <div className="mx-auto max-w-[720px] space-y-6">
            {header}

            <Block title="Child">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="sm:col-span-2">
                        <Field label="Child's full name" htmlFor="at-name">
                            <input id="at-name" className={inputCls} value={d.full_name} onChange={(e) => set("full_name", e.target.value)} autoComplete="off" maxLength={150} />
                        </Field>
                    </div>
                    <Field label="Date of birth" htmlFor="at-dob">
                        <input id="at-dob" type="date" className={inputCls} value={d.dob} max={options.today} onChange={(e) => set("dob", e.target.value)} />
                    </Field>
                    <Field label="Gender" htmlFor="at-gender">
                        <Select id="at-gender" value={d.gender} onChange={(v) => set("gender", v as Draft["gender"])}>
                            <option value="">Pick</option>
                            <option value="Male">Male</option>
                            <option value="Female">Female</option>
                        </Select>
                    </Field>
                    <div className="sm:col-span-2">
                        <Field label="National or overseas">
                            <div className="max-w-[280px]">
                                <Segmented
                                    label="National or overseas"
                                    value={d.origin}
                                    onChange={(v) => set("origin", v)}
                                    options={[
                                        { value: "national", label: "National" },
                                        { value: "overseas", label: "Overseas" },
                                    ]}
                                />
                            </div>
                        </Field>
                    </div>
                </div>
            </Block>

            <Block title="Parent">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <Field label="Parent's name" htmlFor="at-parent">
                        <input id="at-parent" className={inputCls} value={d.parent_name} onChange={(e) => set("parent_name", e.target.value)} autoComplete="off" maxLength={150} />
                    </Field>
                    <Field label="Parent's phone" htmlFor="at-phone" hint="The WhatsApp number, e.g. 0300 1234567.">
                        <input id="at-phone" type="tel" inputMode="tel" className={inputCls} value={d.parent_phone} onChange={(e) => set("parent_phone", e.target.value)} autoComplete="off" maxLength={30} />
                    </Field>
                </div>
            </Block>

            {dupes.length > 0 && (
                <Panel className="px-4 py-4">
                    <div className="flex items-start gap-3">
                        <Users className="mt-0.5 h-4 w-4 shrink-0 text-warn" aria-hidden />
                        <div className="min-w-0 flex-1">
                            <p className="text-[13px] font-semibold text-ink">
                                {dupes.some((x) => x.kind === "RETAKE") ? "Possible retake" : "Same family?"}
                            </p>
                            <p className="mt-0.5 text-[13px] text-ink-2">
                                Earlier applications match this child or this phone. Link one if this is a retake; the booking saves either way.
                            </p>
                            <ul className="mt-3 divide-y divide-line rounded-lg border border-line">
                                {dupes.map((x) => (
                                    <li key={x.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5 text-[13px]">
                                        <span className="font-medium text-ink">{x.app_no}</span>
                                        <span className="text-ink">{x.full_name}</span>
                                        <span className="text-ink-3">
                                            {x.class.code} · {x.campus.name} · {shortDate(x.test_date)}
                                        </span>
                                        <ApplicationStatusWord status={x.status} />
                                        <Tag>{x.kind === "RETAKE" ? "Name and date of birth" : "Same phone"}</Tag>
                                        <span className="ml-auto">
                                            {retakeOf === x.id ? (
                                                <Button size="sm" variant="ghost" onClick={() => setRetakeOf(null)}>
                                                    Linked as retake · Undo
                                                </Button>
                                            ) : (
                                                <Button size="sm" onClick={() => setRetakeOf(x.id)}>
                                                    Link as retake
                                                </Button>
                                            )}
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    </div>
                </Panel>
            )}

            <Block title="Test">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <Field label="Campus" htmlFor="at-campus">
                        <Select id="at-campus" value={d.campus_id} onChange={(v) => setD((x) => ({ ...x, campus_id: v, ...(classOffered(v, x.class_id) ? {} : { class_id: "", discipline: "" }) }))} disabled={options.campuses.length === 1}>
                            <option value="">Pick</option>
                            {options.campuses.map((c) => (
                                <option key={c.id} value={c.id}>
                                    {c.name}
                                </option>
                            ))}
                        </Select>
                    </Field>
                    <Field label="Class applied for" htmlFor="at-class" hint={notSetUp ? `Classes with no test set up can't be booked yet (${notSetUp}).` : undefined}>
                        <Select id="at-class" value={d.class_id} onChange={(v) => setD((x) => ({ ...x, class_id: v, discipline: "" }))}>
                            <option value="">Pick</option>
                            {classes.map((c) => (
                                <option key={c.id} value={c.id} disabled={!c.is_set_up}>
                                    {c.code}
                                    {c.is_set_up ? "" : " (not set up)"}
                                </option>
                            ))}
                        </Select>
                    </Field>
                    {cls && cls.disciplines.length > 0 && (
                        <Field label="Discipline" htmlFor="at-discipline">
                            <Select id="at-discipline" value={d.discipline} onChange={(v) => set("discipline", v)}>
                                <option value="">Pick</option>
                                {cls.disciplines.map((x) => (
                                    <option key={x} value={x}>
                                        {x}
                                    </option>
                                ))}
                            </Select>
                        </Field>
                    )}
                    <Field label="Academic year joining" htmlFor="at-session" hint="The year the child would join. AT numbers run per year.">
                        <Select id="at-session" value={session} onChange={(v) => set("session", v)}>
                            {!session && <option value="">Pick a class first</option>}
                            {sessions.map((s) => (
                                <option key={s} value={s}>
                                    {s.replace("-", " – ")}
                                </option>
                            ))}
                        </Select>
                    </Field>
                </div>

                <div className="mt-5 border-t border-line pt-5">
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <Field label="Test date" htmlFor="at-date">
                            <input
                                id="at-date"
                                type="date"
                                className={inputCls}
                                value={d.test_date}
                                min={options.today}
                                disabled={!campus}
                                onChange={(e) => {
                                    setDateTouched(true);
                                    set("test_date", e.target.value);
                                }}
                            />
                        </Field>
                        <div className="text-[13px]">
                            <p className="mb-1.5 text-[12px] font-medium text-ink-2">Time and venue</p>
                            {campus ? (
                                <p className="text-ink">
                                    {clock12(campus.test_time)} · <span className="text-ink-2">{campus.venue ?? "The campus address (none on file)"}</span>
                                </p>
                            ) : (
                                <p className="text-ink-3">From the campus&apos;s test rules.</p>
                            )}
                        </div>
                    </div>

                    {campus && suggestion && (
                        <div className="mt-3 space-y-1.5 text-[13px]">
                            {suggestion.suggested ? (
                                <p className="flex flex-wrap items-center gap-2 text-ink-2">
                                    <CalendarDays className="h-4 w-4 text-ink-3" aria-hidden />
                                    Suggested: <span className="font-medium text-ink">{shortDate(suggestion.suggested)}</span>
                                    {suggestion.rule.max_per_saturday != null && (
                                        <span className="text-ink-3">
                                            ({suggestion.booked_on_suggested ?? 0} of {suggestion.rule.max_per_saturday} booked)
                                        </span>
                                    )}
                                    {dateTouched && d.test_date !== suggestion.suggested && (
                                        <button
                                            type="button"
                                            className="font-medium text-brand hover:underline"
                                            onClick={() => {
                                                setDateTouched(false);
                                                set("test_date", suggestion.suggested!);
                                            }}
                                        >
                                            Use it
                                        </button>
                                    )}
                                </p>
                            ) : (
                                <p className="text-bad">No open Saturday in the next six months. Pick a date yourself.</p>
                            )}
                            {suggestion.skipped.map((s) => (
                                <p key={s.date} className="pl-6 text-ink-3">
                                    Skipped {shortDate(s.date)}: {s.reason === "HOLIDAY" ? `holiday${s.note ? ` (${s.note})` : ""}` : `full, ${s.note}`}
                                </p>
                            ))}
                            {checked && checked.date === d.test_date && checked.warnings.length > 0 && (
                                <div className="flex flex-col gap-1 pt-1">
                                    {checked.warnings.map((w) => (
                                        <Status key={w} tone="warn">
                                            {w}
                                        </Status>
                                    ))}
                                </div>
                            )}
                        </div>
                    )}
                </div>
            </Block>

            <Block title="Photo">
                <PhotoCapture value={photo} onChange={setPhoto} disabled={saving} showLabel={false} />
            </Block>

            {error && <Banner tone="bad">{error}</Banner>}

            <div className="flex flex-wrap items-center justify-end gap-3 pb-8">
                {retakeOf && <span className="text-[13px] text-ink-2">Saved as a retake of {dupes.find((x) => x.id === retakeOf)?.app_no}.</span>}
                <Link href="/admission-tests" className={buttonCls("secondary")}>
                    Cancel
                </Link>
                <Button variant="cta" onClick={() => void save()} disabled={saving}>
                    {saving && <Loader2 className={cx("h-4 w-4 animate-spin")} aria-hidden />}
                    Book and print slip
                </Button>
            </div>
        </div>
    );
}
