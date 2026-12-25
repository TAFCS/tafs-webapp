"use client";

import { useEffect, useState } from "react";
import axios from "axios";
import { Camera, Check, ChevronRight, Clock3, LogOut, RefreshCw, Search, ShieldCheck, UserRound } from "lucide-react";
import {
    Avatar,
    Banner,
    Block,
    Button,
    Checkbox,
    EmptyState,
    Field,
    IconButton,
    InkBand,
    Modal,
    PageHeader,
    Panel,
    SearchPill,
    Select,
    StatusPill,
    inputCls,
} from "@/components/ui";
import { useTileAccess } from "@/hooks/use-tile-access";
import api from "@/lib/api";
import { PickupPhoto, PrivateImage } from "./PickupPhoto";

const path = "/v1/early-leave";
const time = (iso: string) =>
    new Date(iso).toLocaleTimeString("en-US", {
        hour: "numeric",
        minute: "2-digit",
        timeZone: "Asia/Karachi",
    });
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" }).format(new Date());
type Student = {
    familyLinked: boolean;
    cc: number;
    name: string;
    gr: string | null;
    image: string | null;
    placement: string;
    confirmation: string;
    alreadyLeft: boolean;
};
type Details = { collector: string; relationship: string; reason: string; verification: string };
type Departure = Details & {
    id: number;
    left_at: string;
    placement: string;
    hasPhoto: boolean;
    staff: { full_name: string };
    student: { cc: number; full_name: string; gr_number: string | null };
};
type Register = { date: string; rows: Departure[]; reasons: string[]; methods: string[] };

function StudentName({ student }: { student: Student }) {
    const [failed, setFailed] = useState(false);
    return (
        <div className="flex min-w-0 items-center gap-3 text-left">
            {student.image && !failed ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                    src={student.image}
                    alt=""
                    referrerPolicy="no-referrer"
                    onError={() => setFailed(true)}
                    className="h-12 w-12 shrink-0 rounded-xl object-cover"
                />
            ) : (
                <Avatar name={student.name} size={42} />
            )}
            <div className="min-w-0 space-y-0.5 break-words">
                <div className="text-[15px] font-semibold">{student.name}</div>
                <div className="text-[13px]">
                    CC {student.cc}
                    {student.gr && " · GR " + student.gr}
                </div>
                <div className="text-[13px]">{student.placement}</div>
            </div>
        </div>
    );
}

function StudentSearch({ select }: { select: (student: Student) => void }) {
    const [query, setQuery] = useState("");
    const [matches, setMatches] = useState<Student[]>([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(false);
    const q = query.trim();
    const valid = q.length > 1 || /^\d$/.test(q);
    useEffect(() => {
        if (!valid) return;
        const controller = new AbortController();
        const timer = setTimeout(async () => {
            try {
                const { data } = await api.get<Student[]>(path + "/students", {
                    params: { q },
                    signal: controller.signal,
                });
                if (!controller.signal.aborted) setMatches(data);
            } catch {
                if (!controller.signal.aborted) setError(true);
            } finally {
                if (!controller.signal.aborted) setLoading(false);
            }
        }, 250);
        return () => {
            clearTimeout(timer);
            controller.abort();
        };
    }, [valid, q]);
    return (
        <Block title="Find a student" icon={Search}>
            <div className="flex flex-wrap items-center gap-3">
                <SearchPill
                    label="Find a student"
                    placeholder="Name, CC or GR number"
                    value={query}
                    busy={valid && loading}
                    onChange={(v) => {
                        setQuery(v);
                        if (v.trim() !== q) {
                            setLoading(true);
                            setMatches([]);
                            setError(false);
                        }
                    }}
                />
                <p className="text-[13px] text-ink-3">Select the student to record a pickup.</p>
            </div>
            <div aria-live="polite">
                {error && <p className="mt-3 text-sm text-bad">Search failed. Check your connection and try again.</p>}
                {valid && !loading && !error && !matches.length && (
                    <p className="mt-3 text-sm text-ink-2">No enrolled student found. Check the name or number.</p>
                )}
                {matches.length > 0 && (
                    <div className="mt-4 max-h-80 divide-y divide-line overflow-y-auto border-t border-line">
                        {matches.map((s) => (
                            <button
                                key={s.cc}
                                disabled={s.alreadyLeft}
                                onClick={() => select(s)}
                                className="flex w-full flex-wrap items-center justify-between gap-3 rounded-lg px-2 py-3 text-ink enabled:hover:bg-sunken"
                            >
                                <StudentName student={s} />
                                {s.alreadyLeft ? (
                                    <StatusPill tone="ok" icon={Check}>
                                        Already recorded
                                    </StatusPill>
                                ) : (
                                    <ChevronRight size={18} />
                                )}
                            </button>
                        ))}
                    </div>
                )}
            </div>
        </Block>
    );
}

function Facts({ details }: { details: Details }) {
    return (
        <dl className="grid gap-3 text-[14px]">
            {Object.entries({
                "Picked up by": details.collector,
                Relationship: details.relationship,
                Reason: details.reason,
                "Authorization checked": details.verification,
            }).map(([key, value]) => (
                <div key={key} className="flex flex-wrap justify-between gap-x-4 gap-y-1">
                    <dt className="text-ink-2">{key}</dt>
                    <dd className="max-w-full break-words font-semibold text-ink">{value}</dd>
                </div>
            ))}
        </dl>
    );
}

function Handover({
    student,
    register,
    capture,
    cancel,
    saved,
}: {
    student: Student;
    register: Register;
    capture: boolean;
    cancel: () => void;
    saved: (at: string) => void;
}) {
    const [details, setDetails] = useState<Details>({ collector: "", relationship: "", reason: "", verification: "" });
    const [photo, setPhoto] = useState<Blob | null>(null);
    const [preparing, setPreparing] = useState(false);
    const [review, setReview] = useState(false);
    const [confirmed, setConfirmed] = useState(false);
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState("");
    const update = (key: keyof Details, value: string) => setDetails((prev) => ({ ...prev, [key]: value }));
    const back = () => {
        if (!busy) {
            setReview(false);
            setConfirmed(false);
            setMessage("");
        }
    };
    const valid =
        [details.collector, details.relationship].every((v) => v.trim().length >= 2 && /\p{L}/u.test(v)) &&
        details.reason &&
        details.verification;
    const declare = async () => {
        if (busy || !confirmed || !valid || preparing) return;
        setBusy(true);
        setMessage("");
        const body = new FormData();
        for (const [k, v] of Object.entries(details)) body.set(k, v.trim());
        body.set("cc", String(student.cc));
        body.set("confirmation", student.confirmation);
        body.set("confirmed", "yes");
        if (capture && photo) body.set("photo", photo, "pickup.jpg");
        try {
            const result = await api.post<{ left_at: string }>(path, body);
            saved(result.data.left_at);
        } catch (e) {
            const error = axios.isAxiosError(e) ? e.response?.data?.message : null;
            setMessage(
                typeof error === "string"
                    ? error
                    : "Could not confirm the pickup. Check the register before trying again.",
            );
            setBusy(false);
        }
    };
    return (
        <div className="space-y-4">
            <InkBand className="flex flex-wrap items-center justify-between gap-3">
                <StudentName student={student} />
                <Button variant="onInk" onClick={cancel}>
                    Change student
                </Button>
            </InkBand>
            <Block title="Pickup details" icon={UserRound}>
                <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Name of person collecting" htmlFor="collector">
                        <input
                            id="collector"
                            autoComplete="off"
                            className={inputCls}
                            maxLength={100}
                            value={details.collector}
                            placeholder="Full name"
                            onChange={(e) => update("collector", e.target.value)}
                        />
                    </Field>
                    <Field label="Relationship to student" htmlFor="relationship">
                        <input
                            id="relationship"
                            autoComplete="off"
                            className={inputCls}
                            maxLength={50}
                            value={details.relationship}
                            placeholder="Mother, father, driver or other"
                            onChange={(e) => update("relationship", e.target.value)}
                        />
                    </Field>
                    <Field label="Reason for early leave" htmlFor="reason">
                        <Select id="reason" value={details.reason} onChange={(v) => update("reason", v)}>
                            <option value="">Select reason</option>
                            {register.reasons.map((r) => (
                                <option key={r}>{r}</option>
                            ))}
                        </Select>
                    </Field>
                    <Field label="How was pickup authorized?" htmlFor="verification">
                        <Select
                            id="verification"
                            value={details.verification}
                            onChange={(v) => update("verification", v)}
                        >
                            <option value="">Select verification method</option>
                            {register.methods.map((m) => (
                                <option key={m}>{m}</option>
                            ))}
                        </Select>
                    </Field>
                    {capture && <PickupPhoto image={photo} onChange={setPhoto} onBusy={setPreparing} />}
                </div>
                <div className="mt-5 flex flex-wrap justify-end gap-2 border-t border-line pt-4">
                    <Button onClick={cancel}>Cancel</Button>
                    <Button variant="cta" disabled={!valid || preparing} onClick={() => setReview(true)}>
                        Review pickup <ChevronRight size={16} />
                    </Button>
                </div>
            </Block>
            {review && (
                <Modal
                    title="Confirm student and pickup"
                    icon={ShieldCheck}
                    closeOnBackdrop={false}
                    onClose={back}
                    footer={
                        <>
                            <Button disabled={busy} onClick={back}>
                                Edit
                            </Button>
                            <Button variant="primary" disabled={!confirmed || busy} onClick={declare}>
                                {busy ? "Recording…" : "Declare early leave"}
                            </Button>
                        </>
                    }
                >
                    <div className="space-y-4">
                        <InkBand>
                            <StudentName student={student} />
                        </InkBand>
                        <Facts details={details} />
                        {photo && capture && <PrivateImage image={photo} />}
                        <p className="text-[13px] text-ink-2">
                            {student.familyLinked
                                ? "The parent app will show the pickup time, name, relationship and reason."
                                : "This student has no linked family. This pickup will only appear in the school register."}{" "}
                            The school records the time when you declare leave.
                        </p>
                        <label className="flex items-start gap-2 text-[14px] font-medium text-ink">
                            <span className="mt-0.5 shrink-0">
                                <Checkbox checked={confirmed} disabled={busy} onChange={setConfirmed} />
                            </span>
                            I verified this student’s identity and the collector’s authorization. The student is leaving
                            now.
                        </label>
                        {message && <Banner tone="bad">{message}</Banner>}
                    </div>
                </Modal>
            )}
        </div>
    );
}

function RecordDetails({ row, close }: { row: Departure; close: () => void }) {
    const [photo, setPhoto] = useState<Blob | null>(null);
    const [error, setError] = useState(false);
    const [busy, setBusy] = useState(false);
    async function openPhoto() {
        setBusy(true);
        setError(false);
        try {
            const result = await api.get<Blob>(path + "/" + row.id + "/photo", { responseType: "blob" });
            setPhoto(result.data);
        } catch {
            setError(true);
        } finally {
            setBusy(false);
        }
    }
    return (
        <Modal title={row.student.full_name} subtitle={"CC " + row.student.cc + " · " + row.placement} onClose={close}>
            <div className="space-y-4">
                <StatusPill icon={Clock3} tone="ok">
                    Early leave · {time(row.left_at)} PKT
                </StatusPill>
                <Facts details={row} />
                <p className="text-[13px] text-ink-2">Recorded by {row.staff.full_name}</p>
                {row.hasPhoto &&
                    (photo ? (
                        <PrivateImage image={photo} />
                    ) : (
                        <Button disabled={busy} onClick={openPhoto}>
                            <Camera size={16} />
                            View pickup photo
                        </Button>
                    ))}
                {error && <Banner tone="bad">Unable to open this photo. Check access and try again.</Banner>}
            </div>
        </Modal>
    );
}

export default function EarlyLeavePage() {
    const { can, hasTile } = useTileAccess("attendance.early_leave");
    const view = hasTile && can("view");
    const [date, setDate] = useState("");
    const [refresh, setRefresh] = useState(0);
    const [register, setRegister] = useState<Register | null>(null);
    const [student, setStudent] = useState<Student | null>(null);
    const [detail, setDetail] = useState<Departure | null>(null);
    const [notice, setNotice] = useState("");
    const [error, setError] = useState(false);
    const [filter, setFilter] = useState("");
    const day = date || today();
    useEffect(() => {
        if (!view) return;
        const controller = new AbortController();
        api.get<Register>(path, { params: { date: day }, signal: controller.signal })
            .then(({ data }) => {
                if (!controller.signal.aborted) {
                    setRegister(data);
                    setError(false);
                }
            })
            .catch(() => {
                if (!controller.signal.aborted) {
                    setRegister(null);
                    setError(true);
                }
            });
        return () => controller.abort();
    }, [day, refresh, view]);
    if (!view) return <EmptyState icon={ShieldCheck} title="Early Leave access required" />;
    const active = register?.date === day ? register : null;
    const editing = Boolean(student && active && can("declare") && day === today());
    const rows =
        active?.rows.filter((r) =>
            [r.student.full_name, r.student.cc, r.student.gr_number, r.collector, r.placement]
                .join(" ")
                .toLowerCase()
                .includes(filter.trim().toLowerCase()),
        ) ?? [];
    function reload(selected: string) {
        setStudent(null);
        setDetail(null);
        setDate(selected);
        setError(false);
        setFilter("");
        setRegister(null);
        setRefresh((n) => n + 1);
    }
    return (
        <div className="space-y-6 pb-10">
            <PageHeader
                title="Early Leave"
                subtitle={can("declare") ? "Verify and record student pickups." : "Review confirmed student pickups."}
            />
            {notice && (
                <Banner tone="ok" icon={Check} onClose={() => setNotice("")}>
                    {notice}
                </Banner>
            )}
            {error && <Banner tone="bad">Unable to load the register. Refresh to try again.</Banner>}
            {can("declare") &&
                active &&
                day === today() &&
                (student ? (
                    <Handover
                        key={student.cc}
                        student={student}
                        register={active}
                        capture={can("photo.capture")}
                        cancel={() => setStudent(null)}
                        saved={(at) => {
                            setNotice("Early leave recorded for " + student.name + " at " + time(at) + " PKT.");
                            setStudent(null);
                            reload("");
                        }}
                    />
                ) : (
                    <StudentSearch
                        select={(s) => {
                            setNotice("");
                            setStudent(s);
                        }}
                    />
                ))}
            {!editing && (
                <section className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2">
                            <h2 className="text-[17px] font-semibold text-ink">
                                {day === today() ? "Today’s departures" : "Departures"}
                            </h2>
                            {active && (
                                <StatusPill>
                                    {filter ? rows.length + " of " : ""}
                                    {active.rows.length}
                                </StatusPill>
                            )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                            {can("history") && (
                                <>
                                    {day !== today() && <Button onClick={() => reload("")}>Today</Button>}
                                    <div>
                                        <input
                                            aria-label="Register date"
                                            type="date"
                                            className={inputCls}
                                            value={day}
                                            max={today()}
                                            onChange={(e) => {
                                                if (e.target.value && e.target.validity.valid) {
                                                    setNotice("");
                                                    reload(e.target.value);
                                                }
                                            }}
                                        />
                                    </div>
                                </>
                            )}
                            <IconButton label="Refresh register" icon={RefreshCw} onClick={() => reload(date)} />
                        </div>
                    </div>
                    {active && active.rows.length > 0 && (
                        <div className="flex">
                            <SearchPill
                                value={filter}
                                onChange={setFilter}
                                label="Filter register"
                                placeholder="Filter by student, class or collector"
                            />
                        </div>
                    )}
                    {!active && !error && (
                        <p role="status" className="text-sm text-ink-2">
                            Loading register…
                        </p>
                    )}
                    {active && (
                        <Panel className="overflow-hidden">
                            {!rows.length ? (
                                <EmptyState
                                    icon={LogOut}
                                    title={filter ? "No matching pickups" : "No early departures recorded"}
                                >
                                    {filter
                                        ? "Try a different name or class."
                                        : "Confirmed pickups for this school day will appear here."}
                                </EmptyState>
                            ) : (
                                <ul className="divide-y divide-line">
                                    {rows.map((r) => (
                                        <li key={r.id}>
                                            <button
                                                onClick={() => setDetail(r)}
                                                className="flex w-full items-center gap-3 px-4 py-4 text-left text-[13px] text-ink hover:bg-sunken sm:gap-5"
                                            >
                                                <span className="w-20 shrink-0 font-semibold tabular-nums">
                                                    {time(r.left_at)}
                                                </span>
                                                <span className="grid min-w-0 flex-1 gap-2 break-words md:grid-cols-[1.2fr_1fr_1fr] md:items-center">
                                                    <span>
                                                        <span className="block text-sm font-semibold">
                                                            {r.student.full_name}
                                                        </span>
                                                        <span className="text-ink-2">
                                                            CC {r.student.cc} · {r.placement}
                                                        </span>
                                                    </span>
                                                    <span>
                                                        <span className="block text-ink-3">Picked up by</span>
                                                        {r.collector} ({r.relationship})
                                                    </span>
                                                    <span>
                                                        <span className="block text-ink-3">Reason</span>
                                                        {r.reason}
                                                    </span>
                                                </span>
                                                <ChevronRight className="shrink-0 text-ink-3" size={16} />
                                            </button>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </Panel>
                    )}
                </section>
            )}
            {detail && <RecordDetails row={detail} close={() => setDetail(null)} />}
        </div>
    );
}
