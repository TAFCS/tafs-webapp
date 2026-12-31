"use client";

// Mirror of the student record the directory opens (StudentDetailPanel and its
// tabs): the header actions, the status menu and one tab per part of the record.
import { useState, type ReactNode } from "react";
import { Award, CheckCircle2, Pencil, Printer, ShieldAlert, UserCheck } from "lucide-react";
import { Avatar, Banner, Button, Field, FieldLabel, Panel, Segmented, Select, Status, Tag, cx, inputBox, inputCls, rowCls, td, th } from "@/components/ui/primitives";
import { CLASSES, CURRENT_YEAR, SECTIONS, TODAY, campusById, classById, fmtDate } from "../fixtures";
import {
    DIRECTORY_STATUSES,
    HOUSES,
    changeStatus,
    houseById,
    placeOf,
    statusOf,
    suggestPlacement,
    type DirectoryStatus,
    type DirectoryStudent,
    type Period,
    type Placement,
} from "../directory";
import { Drawer, Modal, Tabs, useToast } from "../ui";

const NOT_IN_DEMO = "Not part of this demo";
const TABS = [
    { id: "identity", label: "Identity" },
    { id: "class_grade", label: "Class grade" },
    { id: "admissions", label: "Admissions" },
    { id: "academic", label: "Academic" },
    { id: "progression", label: "Progression" },
    { id: "guardians", label: "Guardians" },
    { id: "documents", label: "Documents" },
    { id: "biometric", label: "Biometric" },
    { id: "logs", label: "Logs" },
] as const;
type TabId = (typeof TABS)[number]["id"];
const AWAY: DirectoryStatus[] = ["LEFT", "EXPELLED", "GRADUATED"];

type Props = {
    student: DirectoryStudent;
    all: DirectoryStudent[];
    onClose: () => void;
    onSwitch: (cc: number) => void;
    onChange: (next: DirectoryStudent) => void;
};

export function StudentPanel({ student: s, all, onClose, onSwitch, onChange }: Props) {
    const toast = useToast();
    const [tab, setTab] = useState<TabId>("identity");
    const [target, setTarget] = useState<DirectoryStatus | null>(null);
    const { cls } = placeOf(s);

    const save = (type: Period["type"], reason: string, placement?: Placement) => {
        if (!target) return;
        onChange(changeStatus(s, target, type, reason, placement));
        setTarget(null);
        setTab("progression");
        toast(`${s.name} is now ${statusOf(target).label.toLowerCase()}.`);
    };

    return (
        <>
            <Drawer
                width={940}
                title={s.name}
                subtitle={`C.C. # ${s.cc}${s.gr ? ` · G.R. # ${s.gr}` : ""}${cls ? ` · ${cls}` : ""}${s.section ? ` · Sec ${s.section}` : ""}`}
                // Escape and the backdrop close the status window first, not the record behind it.
                onClose={() => (target ? undefined : onClose())}
                tabs={
                    <div className="space-y-4">
                        <div className="flex flex-wrap items-end gap-2 px-6">
                            <div className="w-full sm:w-48">
                                <FieldLabel htmlFor="sd-status">Change status</FieldLabel>
                                <Select id="sd-status" value={s.status} onChange={(v) => v !== s.status && setTarget(v as DirectoryStatus)}>
                                    {DIRECTORY_STATUSES.filter((x) => x.id !== "QUICK_ADMISSION").map((x) => (
                                        <option key={x.id} value={x.id}>
                                            {x.label}
                                        </option>
                                    ))}
                                </Select>
                            </div>
                            <div className="flex flex-wrap gap-2 sm:ml-auto">
                                <Button disabled title={NOT_IN_DEMO}>
                                    <Printer className="h-4 w-4" aria-hidden /> Print profile
                                </Button>
                                <Button disabled title={NOT_IN_DEMO}>
                                    <Award className="h-4 w-4" aria-hidden /> Certificates & documents
                                </Button>
                                <Button disabled title={NOT_IN_DEMO}>
                                    <ShieldAlert className="h-4 w-4" aria-hidden /> Deletion
                                </Button>
                            </div>
                        </div>
                        <Tabs tabs={TABS.map((t) => ({ ...t }))} value={tab} onChange={setTab} />
                    </div>
                }
            >
                <div className="space-y-4">
                    {tab === "identity" && <Identity s={s} />}
                    {tab === "class_grade" && <ClassGrade s={s} />}
                    {tab === "admissions" && <Admissions s={s} />}
                    {tab === "academic" && <Academic s={s} />}
                    {tab === "progression" && <Progression s={s} />}
                    {tab === "guardians" && <Guardians s={s} all={all} onSwitch={onSwitch} />}
                    {tab === "documents" && <Documents s={s} />}
                    {tab === "biometric" && <Biometric s={s} />}
                    {tab === "logs" && <Logs s={s} />}
                </div>
            </Drawer>

            {target === "ENROLLED" && s.status === "SOFT_ADMISSION" && <EnrollModal s={s} all={all} onClose={() => setTarget(null)} onSave={(p) => save("ENROLLED", "", p)} />}
            {target === "ENROLLED" && AWAY.includes(s.status) && <ReturnModal s={s} all={all} onClose={() => setTarget(null)} onSave={save} />}
            {target && target !== "ENROLLED" && <LifecycleModal s={s} target={target} onClose={() => setTarget(null)} onSave={(reason) => save(target as Period["type"], reason)} />}
        </>
    );
}

// ─── Shared pieces ───────────────────────────────────────────────────────────

function Card({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
    return (
        <Panel className="p-5">
            <div className="mb-4 flex min-h-8 flex-wrap items-center justify-between gap-3">
                <h3 className="text-[15px] font-semibold text-ink">{title}</h3>
                {aside ?? (
                    <Button size="sm" disabled title={NOT_IN_DEMO}>
                        <Pencil className="h-3.5 w-3.5" aria-hidden /> Edit
                    </Button>
                )}
            </div>
            {children}
        </Panel>
    );
}

function Facts({ rows, className }: { rows: Array<[string, ReactNode]>; className?: string }) {
    return (
        <dl className={cx("grid gap-x-6 gap-y-4", className ?? "grid-cols-2 md:grid-cols-3")}>
            {rows.map(([label, value]) => (
                <div key={label} className="min-w-0">
                    <dt className="text-[12px] text-ink-3">{label}</dt>
                    <dd className="mt-0.5 break-words text-[13px] font-medium tabular-nums text-ink">{value || "N/A"}</dd>
                </div>
            ))}
        </dl>
    );
}

function HouseName({ id }: { id: number | null }) {
    const house = houseById(id);
    if (!house) return <>—</>;
    return (
        <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: house.color }} aria-hidden />
            {house.name}
        </span>
    );
}

// ─── Tabs ────────────────────────────────────────────────────────────────────

function Identity({ s }: { s: DirectoryStudent }) {
    const { cls } = placeOf(s);
    return (
        <>
            <Card title="Basic information">
                <div className="grid gap-6 md:grid-cols-[240px_minmax(0,1fr)]">
                    <div className="space-y-4 md:border-r md:border-line md:pr-6">
                        <div className="flex items-center gap-4 md:block md:space-y-3">
                            <Avatar name={s.name} size={88} />
                            <div>
                                <p className="text-[15px] font-semibold text-ink">{s.name}</p>
                                <p className="text-[12px] tabular-nums text-ink-3">
                                    C.C. # {s.cc}
                                    {s.gr && ` · G.R. # ${s.gr}`}
                                    {cls && ` · ${cls}`}
                                    {s.section && ` · Sec ${s.section}`}
                                </p>
                            </div>
                        </div>
                        {s.uniformPhotoPending && (
                            <Banner tone="warn" title={s.hasPhoto ? "Needs a school uniform photo" : "No photo yet"}>
                                {s.hasPhoto ? "This is still the photo from admission. Upload one in school uniform to clear this." : "Upload a photo in school uniform."}
                            </Banner>
                        )}
                        <Facts
                            className="grid-cols-2 md:grid-cols-1"
                            rows={[
                                ["Gender", s.gender],
                                ["Email address", s.email],
                                ["Primary phone", s.guardian?.phone ?? "Phone N/A"],
                                ["WhatsApp", s.guardian?.phone ?? "WhatsApp N/A"],
                            ]}
                        />
                    </div>
                    <div className="space-y-6">
                        <Facts
                            rows={[
                                ["G.R. #", s.gr],
                                ["Place of birth", "Karachi"],
                                ["Birth date", fmtDate(s.dob)],
                                ["Student CNIC", s.cnic],
                                ["Primary guardian CNIC", s.guardian?.cnic],
                                ["Religion", "Islam"],
                                ["Nationality", "Pakistani"],
                                ["Admission age", `${Number(s.admitted.slice(0, 4)) - Number(s.dob.slice(0, 4))} years`],
                                ["Enrollment status", statusOf(s.status).label],
                                ["Academic discipline", s.discipline],
                            ]}
                        />
                        <div>
                            <h4 className="mb-1 text-[13px] font-semibold text-ink">Fee & privacy status</h4>
                            <ul className="divide-y divide-line">
                                {["Sibling", "Merit Scholarship", "Fee Endowment"].map((c) => (
                                    <li key={c} className="flex min-h-10 items-center justify-between gap-3 text-[13px] text-ink-2">
                                        {c}
                                        {s.categories.includes(c) ? <Tag tone="ok">Active</Tag> : <Tag>No</Tag>}
                                    </li>
                                ))}
                                <li className="flex min-h-10 items-center justify-between gap-3 text-[13px] text-ink-2">
                                    Publicity consent
                                    {s.publicityConsent ? <Tag tone="ok">Granted</Tag> : <Tag tone="warn">No consent</Tag>}
                                </li>
                                <li className="flex min-h-10 items-center justify-between gap-3 text-[13px] text-ink-2">
                                    Physical impairment <Tag>None</Tag>
                                </li>
                            </ul>
                        </div>
                    </div>
                </div>
            </Card>
            <Card title="Address">
                <Facts
                    rows={[
                        ["Country", "Pakistan"],
                        ["Province", "Sindh"],
                        ["City", "Karachi"],
                    ]}
                />
            </Card>
            <Card title="Medical">
                <Facts className="grid-cols-1" rows={[["Medical details", "Nothing recorded"]]} />
            </Card>
        </>
    );
}

function ClassGrade({ s }: { s: DirectoryStudent }) {
    return (
        <Card title="Placement details">
            <Facts
                className="grid-cols-2 md:grid-cols-4"
                rows={[
                    ["Campus", campusById(s.campus_id)?.name],
                    ["Class", classById(s.class_id)?.description ?? "Not assigned"],
                    ["Section", s.section ?? "Not assigned"],
                    ["Class code", classById(s.class_id)?.code ?? "—"],
                ]}
            />
        </Card>
    );
}

function Admissions({ s }: { s: DirectoryStudent }) {
    const first = classById(s.periods[0]?.class_id);
    const year = Number(s.admitted.slice(0, 4));
    return (
        <>
            <Card title="Admission details">
                <Facts
                    rows={[
                        ["Current academic year", CURRENT_YEAR],
                        ["Date of admission", fmtDate(s.admitted)],
                    ]}
                />
            </Card>
            <Card title="Application history">
                <Facts
                    className="grid-cols-2 md:grid-cols-4"
                    rows={[
                        ["Academic system", first?.segment === "O Level" ? "O Level" : "Primary & Secondary"],
                        ["Discipline", s.discipline],
                        ["Admission taken in", `${first?.description ?? "N/A"}, ${year}-${year + 1}`],
                        ["Application date", fmtDate(s.admitted)],
                    ]}
                />
            </Card>
        </>
    );
}

function Academic({ s }: { s: DirectoryStudent }) {
    return (
        <>
            <Card title="Academic details">
                <Facts
                    className="grid-cols-2 md:grid-cols-4"
                    rows={[
                        ["Current academic year", CURRENT_YEAR],
                        ["House", <HouseName key="h" id={s.house_id} />],
                        ["Date of admission", fmtDate(s.admitted)],
                        ["Academic discipline", s.discipline],
                    ]}
                />
            </Card>
            <Card title="Previous schools">
                {s.previousSchool ? (
                    <Facts
                        className="grid-cols-2 md:grid-cols-4"
                        rows={[
                            ["School name", s.previousSchool],
                            ["Location", "Karachi"],
                            ["Grades", "Class 1 to Class 3"],
                            ["Reason for leaving", "Moved closer to this campus"],
                        ]}
                    />
                ) : (
                    <p className="text-[13px] text-ink-3">No previous schools recorded.</p>
                )}
            </Card>
            <div className="grid gap-4 md:grid-cols-2">
                <Card title="Activities">
                    <p className="text-[13px] text-ink-3">No activities recorded.</p>
                </Card>
                <Card title="Languages">
                    <ul className="space-y-2 text-[13px] text-ink">
                        {["Urdu", "English"].map((l) => (
                            <li key={l} className="flex items-center justify-between gap-3">
                                {l}
                                <span className="flex gap-1.5">
                                    <Tag>Speaks</Tag>
                                    <Tag>Reads</Tag>
                                    <Tag>Writes</Tag>
                                </span>
                            </li>
                        ))}
                    </ul>
                </Card>
            </div>
        </>
    );
}

const PERIOD_TONE: Record<Period["type"], "ok" | "warn" | "bad" | "brand" | "neutral"> = {
    ENROLLED: "ok",
    PROMOTED: "brand",
    SOFT_ADMISSION: "neutral",
    LEFT: "warn",
    EXPELLED: "bad",
    GRADUATED: "brand",
    REINSTATED: "ok",
    READMITTED: "ok",
};
const typeLabel = (t: Period["type"]) => t.charAt(0) + t.slice(1).toLowerCase().replace("_", " ");
const AWAY_LABEL: Partial<Record<Period["type"], string>> = { LEFT: "Left the school", EXPELLED: "Expelled", GRADUATED: "Graduated" };

function Progression({ s }: { s: DirectoryStudent }) {
    if (s.periods.length === 0) return <p className="py-12 text-center text-[13px] text-ink-3">No progression history recorded yet.</p>;
    return (
        <div className="overflow-x-auto rounded-xl border border-line">
            <table className="w-full min-w-[820px] border-collapse">
                <thead>
                    <tr>
                        {["Period", "Status", "Class", "Section", "House", "Campus", "G.R. #", "Moved by"].map((h) => (
                            <th key={h} scope="col" className={th}>
                                {h}
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody>{[...s.periods].reverse().map((p) => <PeriodRows key={p.id} p={p} back={s.periods[s.periods.indexOf(p) + 1]} />)}</tbody>
            </table>
        </div>
    );
}

/** One period. A departure also gets a band saying how long they were away and how they came back. */
function PeriodRows({ p, back }: { p: Period; back?: Period }) {
    const cls = classById(p.class_id)?.description;
    const away = AWAY_LABEL[p.type];
    return (
        <>
            {away && (
                <tr>
                    <td colSpan={8} className="border-b border-line bg-warn-tint px-3 py-2.5 text-[13px] text-ink">
                        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <span className="font-semibold">{away}</span>
                            <span className="tabular-nums text-ink-2">{p.to ? `${fmtDate(p.from)} to ${fmtDate(p.to)}` : p.from === TODAY ? "Away from today" : `Away since ${fmtDate(p.from)}`}</span>
                            {back && <Tag tone={PERIOD_TONE[back.type]}>{typeLabel(back.type)}</Tag>}
                        </span>
                        {p.note && <span className="mt-0.5 block text-[12px] text-ink-2">{p.note}</span>}
                    </td>
                </tr>
            )}
            <tr className={rowCls}>
                <td className={cx(td, "whitespace-nowrap tabular-nums")}>
                    {fmtDate(p.from)} to {p.to ? fmtDate(p.to) : "present"}
                </td>
                <td className={td}>
                    <Tag tone={PERIOD_TONE[p.type]}>{typeLabel(p.type)}</Tag>
                </td>
                <td className={td}>{cls ? (p.type === "GRADUATED" ? `Graduated from ${cls}` : cls) : "—"}</td>
                <td className={td}>{p.section ?? "—"}</td>
                <td className={cx(td, "whitespace-nowrap")}>
                    <HouseName id={p.house_id} />
                </td>
                <td className={td}>{campusById(p.campus_id)?.name}</td>
                <td className={cx(td, "tabular-nums")}>{p.gr ?? "—"}</td>
                <td className={cx(td, "text-ink-2")}>{p.by}</td>
            </tr>
        </>
    );
}

function Guardians({ s, all, onSwitch }: { s: DirectoryStudent; all: DirectoryStudent[]; onSwitch: (cc: number) => void }) {
    const siblings = s.family_id == null ? [] : all.filter((x) => x.family_id === s.family_id && x.cc !== s.cc);
    const g = s.guardian;
    return (
        <>
            <Card title="Family / household connection">
                {s.family_id == null ? (
                    <p className="text-[13px] text-ink-3">Not linked to a family yet.</p>
                ) : (
                    <div className="space-y-3">
                        <Facts
                            rows={[
                                ["Household", `${g?.name.split(" ").at(-1)} family`],
                                ["Family ID", `#${s.family_id}`],
                            ]}
                        />
                        <div className="flex flex-wrap items-center gap-2 text-[13px] text-ink-2">
                            Siblings:
                            {siblings.length === 0 && <span className="text-ink-3">None at this school</span>}
                            {siblings.map((x) => (
                                <Button key={x.cc} size="sm" onClick={() => onSwitch(x.cc)}>
                                    {x.name}
                                </Button>
                            ))}
                        </div>
                    </div>
                )}
            </Card>
            <Card title={`Guardians (${g ? 1 : 0})`}>
                {g ? (
                    <div className="flex flex-wrap items-start gap-4">
                        <Avatar name={g.name} size={44} />
                        <div className="min-w-0 flex-1 basis-64 space-y-4">
                            <div className="flex flex-wrap items-center gap-2">
                                <p className="text-[15px] font-semibold text-ink">{g.name}</p>
                                <Tag>{g.relationship}</Tag>
                                <Tag tone="brand">Primary contact</Tag>
                                <Tag tone="highlight">Emergency contact</Tag>
                            </div>
                            <Facts
                                rows={[
                                    ["CNIC", g.cnic],
                                    ["Occupation", g.occupation],
                                    ["Phone", g.phone],
                                    ["WhatsApp", g.phone],
                                    ["Email", `${g.name.toLowerCase().replace(/ /g, ".")}@example.com`],
                                    ["Parent app", s.appSignup ? "Signed up" : "Not signed up"],
                                ]}
                            />
                        </div>
                    </div>
                ) : (
                    <p className="text-[13px] text-ink-3">No guardians linked.</p>
                )}
            </Card>
        </>
    );
}

function Documents({ s }: { s: DirectoryStudent }) {
    const missing = s.documents.filter((d) => d.required && !d.file);
    const required = s.documents.filter((d) => d.required).length;
    return (
        <>
            {missing.length === 0 ? (
                <Banner tone="ok" icon={CheckCircle2} title={`All ${required} required documents on file`} />
            ) : (
                <Banner tone="warn" title={`${missing.length} of ${required} required documents missing`}>
                    {missing.map((d) => d.name).join(", ")}
                </Banner>
            )}
            {(["Student", "Guardian"] as const).map((owner) => (
                <Card
                    key={owner}
                    title={`${owner} documents`}
                    aside={
                        <Button size="sm" disabled title={NOT_IN_DEMO}>
                            File a document
                        </Button>
                    }
                >
                    <ul className="divide-y divide-line">
                        {s.documents
                            .filter((d) => d.owner === owner)
                            .map((d) => (
                                <li key={d.name} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2.5 first:pt-0 last:pb-0">
                                    <div className="min-w-0">
                                        <p className="text-[13px] font-medium text-ink">{d.name}</p>
                                        <p className="text-[12px] tabular-nums text-ink-3">{d.file ? `${d.file} · filed ${fmtDate(d.filed)}` : d.required ? "Required" : "Optional"}</p>
                                    </div>
                                    {d.file ? <Tag tone={d.version > 1 ? "brand" : "neutral"}>Version {d.version}</Tag> : <Tag tone={d.required ? "bad" : "neutral"}>{d.required ? "Missing" : "Not filed"}</Tag>}
                                </li>
                            ))}
                    </ul>
                </Card>
            ))}
        </>
    );
}

function Biometric({ s }: { s: DirectoryStudent }) {
    return (
        <Card
            title="Biometric device mappings"
            aside={
                <Button size="sm" disabled title={NOT_IN_DEMO}>
                    Add mapping
                </Button>
            }
        >
            {s.biometricPin ? (
                <div className="overflow-x-auto">
                    <table className="w-full min-w-[480px] border-collapse">
                        <thead>
                            <tr>
                                {["Device", "PIN", "Display name", "Status"].map((h) => (
                                    <th key={h} scope="col" className={th}>
                                        {h}
                                    </th>
                                ))}
                            </tr>
                        </thead>
                        <tbody>
                            <tr className={rowCls}>
                                <td className={td}>{campusById(s.campus_id)?.name}, main gate</td>
                                <td className={cx(td, "tabular-nums")}>{s.biometricPin}</td>
                                <td className={td}>{s.name}</td>
                                <td className={td}>
                                    <Status tone="ok">Active</Status>
                                </td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            ) : (
                <p className="text-[13px] text-ink-3">No device PINs mapped to this student. Add a mapping so biometric punches are recognized.</p>
            )}
        </Card>
    );
}

function Logs({ s }: { s: DirectoryStudent }) {
    return (
        <ol className="space-y-3">
            {s.logs.map((l) => (
                <li key={l.id} className="rounded-xl border border-line p-4">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                        <h3 className="text-[14px] font-semibold text-ink">{l.title}</h3>
                        <p className="text-[12px] tabular-nums text-ink-3">
                            {l.by} · {fmtDate(l.at)}
                        </p>
                    </div>
                    {l.note && <p className="mt-1 text-[13px] text-ink-2">{l.note}</p>}
                    {l.changes.length > 0 && (
                        <dl className="mt-3 space-y-1.5">
                            {l.changes.map((c) => (
                                <div key={c.field} className="grid gap-x-3 gap-y-1 text-[13px] sm:grid-cols-[140px_1fr_1fr]">
                                    <dt className="text-ink-3">{c.field}</dt>
                                    <dd className="rounded-md bg-bad-tint px-2 py-0.5 text-ink">{c.from}</dd>
                                    <dd className="rounded-md bg-ok-tint px-2 py-0.5 text-ink">{c.to}</dd>
                                </div>
                            ))}
                        </dl>
                    )}
                </li>
            ))}
        </ol>
    );
}

// ─── Status changes ──────────────────────────────────────────────────────────

const LIFECYCLE: Partial<Record<DirectoryStatus, { title: string; body: string; confirm: string }>> = {
    GRADUATED: { title: "Graduate student", confirm: "Graduate", body: "This will mark the student as graduated. They will no longer appear in active enrollment lists." },
    EXPELLED: { title: "Expel student", confirm: "Expel", body: "The student will be removed from classes due to disciplinary or other reasons." },
    LEFT: { title: "Mark as left", confirm: "Mark as left", body: "Use this if the student has withdrawn from the school (e.g. transfer, family moving)." },
    SOFT_ADMISSION: {
        title: "Move to soft admission",
        confirm: "Move",
        body: "This will move the student back to Soft admission status. They will need to be formally enrolled again before attending classes.",
    },
};

function Reason({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
    return (
        <Field label="Reason" htmlFor="sd-reason">
            <textarea id="sd-reason" rows={3} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className={cx(inputBox, "w-full px-3 py-2")} />
        </Field>
    );
}

function LifecycleModal({ s, target, onClose, onSave }: { s: DirectoryStudent; target: DirectoryStatus; onClose: () => void; onSave: (reason: string) => void }) {
    const [reason, setReason] = useState("");
    const copy = LIFECYCLE[target];
    if (!copy) return null;
    return (
        <Modal
            title={copy.title}
            subtitle={s.name}
            onClose={onClose}
            footer={
                <>
                    <Button onClick={onClose}>Cancel</Button>
                    <Button variant={target === "EXPELLED" ? "danger" : "primary"} disabled={!reason.trim()} title={reason.trim() ? undefined : "Write a reason first"} onClick={() => onSave(reason.trim())}>
                        {copy.confirm}
                    </Button>
                </>
            }
        >
            <div className="space-y-4">
                <p className="text-[13px] text-ink-2">{copy.body}</p>
                <Reason value={reason} onChange={setReason} placeholder="Enter a brief explanation…" />
            </div>
        </Modal>
    );
}

/** G.R. #, section and house, each filled in with the suggestion. Used to enroll and to readmit. */
function PlacementFields({ value, suggested, onChange, withClass }: { value: Placement; suggested: Placement; onChange: (p: Placement) => void; withClass?: boolean }) {
    const set = (p: Partial<Placement>) => onChange({ ...value, ...p });
    return (
        <div className="grid gap-4 sm:grid-cols-2">
            {withClass && (
                <Field label="Class" htmlFor="sd-class">
                    <Select id="sd-class" value={value.class_id ?? ""} onChange={(v) => set({ class_id: Number(v) })}>
                        {CLASSES.map((c) => (
                            <option key={c.id} value={c.id}>
                                {c.description}
                            </option>
                        ))}
                    </Select>
                </Field>
            )}
            <Field label="Assigned G.R. #" hint={value.gr === suggested.gr ? "Recommended: the next in sequence" : `Recommended: ${suggested.gr}`} htmlFor="sd-gr">
                <input id="sd-gr" value={value.gr} onChange={(e) => set({ gr: e.target.value })} className={cx(inputCls, "tabular-nums")} />
            </Field>
            <Field label="Section" htmlFor="sd-section">
                <Select id="sd-section" value={value.section ?? ""} onChange={(v) => set({ section: v })}>
                    {SECTIONS.map((x) => (
                        <option key={x} value={x}>
                            Section {x}
                            {x === suggested.section ? " (recommended)" : ""}
                        </option>
                    ))}
                </Select>
            </Field>
            <div className="sm:col-span-2" role="radiogroup" aria-label="House">
                <p className="mb-1.5 text-[12px] font-medium text-ink-2">House, balanced by size</p>
                <div className="grid grid-cols-2 gap-2">
                    {HOUSES.map((h) => {
                        const on = value.house_id === h.id;
                        return (
                            <button
                                key={h.id}
                                type="button"
                                role="radio"
                                aria-checked={on}
                                onClick={() => set({ house_id: h.id })}
                                className={cx("flex min-h-11 items-center gap-2 rounded-xl border px-3 text-left text-[13px] font-medium text-ink transition-colors duration-100", on ? "border-brand bg-brand-tint" : "border-line hover:bg-sunken")}
                            >
                                <HouseName id={h.id} />
                                {suggested.house_id === h.id && <span className="ml-auto text-[12px] font-normal text-ink-2">Recommended</span>}
                            </button>
                        );
                    })}
                </div>
            </div>
        </div>
    );
}

function EnrollModal({ s, all, onClose, onSave }: { s: DirectoryStudent; all: DirectoryStudent[]; onClose: () => void; onSave: (p: Placement) => void }) {
    const suggested = suggestPlacement(all, s.class_id, s.campus_id);
    const [value, setValue] = useState(suggested);
    return (
        <Modal
            icon={UserCheck}
            title="Finalize enrollment"
            subtitle={`For ${s.name}`}
            onClose={onClose}
            footer={
                <>
                    <Button onClick={onClose}>Cancel</Button>
                    <Button variant="cta" disabled={!value.gr.trim()} title={value.gr.trim() ? undefined : "Enter a G.R. # first"} onClick={() => onSave(value)}>
                        <UserCheck className="h-4 w-4" aria-hidden /> Confirm enrollment
                    </Button>
                </>
            }
        >
            <PlacementFields value={value} suggested={suggested} onChange={setValue} />
        </Modal>
    );
}

const RETURN_COPY = {
    REINSTATED: "Reverse the departure. The student resumes their existing class, section, house and G.R. #. The time away is recorded as a gap in one continuous enrollment.",
    READMITTED: "Treat this as a fresh admission. You will re-assign class, section, house and G.R. #, and a new admission record is created.",
};

function ReturnModal({ s, all, onClose, onSave }: { s: DirectoryStudent; all: DirectoryStudent[]; onClose: () => void; onSave: (type: Period["type"], reason: string, p?: Placement) => void }) {
    const [mode, setMode] = useState<keyof typeof RETURN_COPY>("REINSTATED");
    const [reason, setReason] = useState("");
    const suggested = suggestPlacement(all, s.class_id ?? s.graduated?.class_id ?? null, s.campus_id);
    const [value, setValue] = useState(suggested);
    const readmit = mode === "READMITTED";
    const ready = reason.trim() !== "" && (!readmit || value.gr.trim() !== "");
    return (
        <Modal
            title="Bring the student back"
            subtitle={`${s.name}, ${statusOf(s.status).label.toLowerCase()}`}
            width={560}
            onClose={onClose}
            footer={
                <>
                    <Button onClick={onClose}>Cancel</Button>
                    <Button variant="primary" disabled={!ready} title={ready ? undefined : "Write a reason first"} onClick={() => onSave(mode, reason.trim(), readmit ? value : undefined)}>
                        {readmit ? "Confirm readmission" : "Confirm reinstatement"}
                    </Button>
                </>
            }
        >
            <div className="space-y-4">
                <Segmented
                    label="How they return"
                    value={mode}
                    onChange={setMode}
                    options={[
                        { value: "REINSTATED", label: "Reinstate" },
                        { value: "READMITTED", label: "Readmit" },
                    ]}
                />
                <p className="text-[13px] text-ink-2">{RETURN_COPY[mode]}</p>
                <Reason value={reason} onChange={setReason} placeholder="Why is this student returning? Shown in the progression history." />
                {readmit && <PlacementFields withClass value={value} suggested={suggested} onChange={setValue} />}
            </div>
        </Modal>
    );
}
