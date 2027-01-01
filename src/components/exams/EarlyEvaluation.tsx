"use client";
import { useEffect, useState, useRef } from "react";
import Link from "next/link";
import { Button, buttonCls, inputCls, PageHeader, Panel } from "@/components/ui";
import { useSocket } from "@/context/SocketContext";
import { useBackGuard } from "@/hooks/use-back-guard";
import { examRunsService, examErrMsg } from "@/lib/exam-runs.service";
import type { EntryRole, Roster } from "@/lib/checker-marks";
import { editBody, isTracing, legacyTracing, skillTitle, type Action, type Evaluation, type Target } from "@/lib/early-years";
import { EvaluationEditor, ratingLabels } from "./EvaluationEditor";

export function EarlyEvaluation({
    id,
    role,
    roster,
    initial,
}: {
    id: number;
    role: EntryRole;
    roster: Roster;
    initial: Evaluation;
}) {
    const [data, setData] = useState(initial);
    const [overview, setOverview] = useState(role === "admin");
    const [section, setSection] = useState("");
    const [cc, setCC] = useState(0);
    const [mode, setMode] = useState<"child" | "skill" | "preview">("child");
    const [area, setArea] = useState("");
    const [node, setNode] = useState(0);
    const [editor, setEditor] = useState<Target>();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");
    const [blocked, setBlocked] = useState(false);
    const writing = useRef(false);
    const generation = useRef(0);
    const { socket } = useSocket();
    const checker = role === "checker",
        admin = role === "admin";
    useBackGuard(editor || busy ? () => window.confirm("Leave this evaluation before saving finishes?") : null);
    useEffect(() => {
        if (editor || busy || blocked) return;
        let live = true,
            loading = false;
        const refresh = async () => {
            if (!live || loading || writing.current || document.hidden) return;
            const version = generation.current;
            loading = true;
            try {
                const fresh = await examRunsService.marks(id, role);
                if (!fresh.evaluation || fresh.role !== role) throw Error();
                if (live && version === generation.current) {
                    setData(fresh.evaluation);
                    setError("");
                }
            } catch {
                if (live && version === generation.current) setBlocked(true);
            } finally {
                loading = false;
            }
        };
        const changed = (event: { runId: number }) => {
            if (event.runId === id) void refresh();
        };
        const timer = setInterval(refresh, 20000);
        socket?.on("examMarksChanged", changed);
        socket?.on("connect", refresh);
        document.addEventListener("visibilitychange", refresh);
        return () => {
            live = false;
            clearInterval(timer);
            socket?.off("examMarksChanged", changed);
            socket?.off("connect", refresh);
            document.removeEventListener("visibilitychange", refresh);
        };
    }, [role, id, socket, editor, busy, blocked]);

    const sections = new Map(data.rows.map((r) => [r.sectionKey, r.campus + " · " + r.section]));
    const sectionId = sections.has(section) ? section : data.rows[0]?.sectionKey;
    const children = data.rows.filter((r) => r.sectionKey === sectionId);
    const child = children.find((r) => r.cc === cc) ?? children[0];
    const fields = data.fields.filter((f) => (mode === "skill" ? children.some((r) => r.cells[f.id]) : child?.cells[f.id]));
    const areas = [...new Set(fields.map((f) => f.domain))];
    const domain = areas.includes(area) ? area : areas[0];
    const skills = fields.filter((f) => f.domain === domain);
    const skill = skills.find((f) => f.id === node) ?? skills[0];
    const targets: Target[] =
        mode === "skill"
            ? children.filter((c) => c.cells[skill?.id]).map((c) => ({ child: c, skill, cell: c.cells[skill.id] }))
            : (mode === "child" ? skills : fields).map((s) => ({ child, skill: s, cell: child.cells[s.id] }));
    const waiting = targets.filter((t) => t.cell.value && !t.cell.final && !legacyTracing(t));
    const score = (rows: Target[]) => rows.filter((r) => r.cell.value).length + " / " + rows.length;
    const firstGap = children.flatMap((c) =>
        data.fields.filter((f) => c.cells[f.id] && !c.cells[f.id].value).map((s) => ({ c, s })),
    )[0];
    const locked = (t: Target) => admin || t.cell.final || (checker && t.cell.hasMaker);
    async function commit(action: Action, list: Target[], value?: string, reason?: string) {
        if (writing.current || blocked) return;
        writing.current = true;
        ++generation.current;
        setBusy(true);
        setError("");
        setNotice("");
        let saved = false;
        try {
            await examRunsService.evaluate(id, role, editBody(action, list, value, reason));
            saved = true;
            setEditor(undefined);
            const fresh = await examRunsService.marks(id, role);
            if (!fresh.evaluation || fresh.role !== role) throw Error();
            setData(fresh.evaluation);
            setNotice(action === "save" ? "Saved" : list.length + " approved");
            if (mode === "skill" && list.length === 1) {
                const next = targets[targets.indexOf(list[0]) + 1];
                if (next)
                    requestAnimationFrame(() =>
                        document.getElementById("response-" + next.child.cc + "-" + next.skill.id)?.focus(),
                    );
            }
        } catch (err) {
            if (saved || [401, 403, 409].includes((err as { response?: { status: number } }).response?.status ?? 0)) {
                setEditor(undefined);
                setBlocked(true);
            } else setError(examErrMsg(err, "Could not verify the save. Refresh before trying again."));
        } finally {
            setBusy(false);
            writing.current = false;
        }
    }
    const header = (
        <PageHeader
            eyebrow={"Marks / " + (admin ? "Review" : checker ? "Checker" : "Maker")}
            title={roster.className}
            subtitle={roster.name + " · " + roster.year}
            actions={
                <Link href="/exams/marks" className={buttonCls()}>
                    All marks
                </Link>
            }
        />
    );
    if (blocked)
        return (
            <div>
                {header}
                <p role="alert">
                    The sheet changed or could not be refreshed. Reload to check the latest saved responses.{" "}
                    <Button onClick={() => location.reload()}>Reload</Button>
                </p>
            </div>
        );
    if (admin && overview && data.rows.length) return <div className="space-y-4">
        {header}
        <EvaluationOverview data={data} open={(student, domain) => {
            setSection(student.sectionKey);
            setCC(student.cc);
            setMode("child");
            setArea(domain);
            setOverview(false);
        }} />
    </div>;
    if (!child || !fields.length)
        return (
            <div>
                {header}
                <p>No eligible students for this assignment.</p>
            </div>
        );
    return (
        <div className="space-y-4">
            {header}
            {admin && <Button disabled={busy} onClick={() => setOverview(true)}>All students and areas</Button>}
            <Panel className="space-y-4 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap gap-1">
                        {(["child", "skill", "preview"] as const).map((m, i) => (
                            <Button
                                key={m}
                                variant={mode === m ? "primary" : "secondary"}
                                aria-pressed={mode === m}
                                onClick={() => setMode(m)}
                            >
                                {["By student", "By skill", "Statement preview"][i]}
                            </Button>
                        ))}
                    </div>
                    {firstGap && mode !== "preview" && (
                        <Button
                            size="sm"
                            onClick={() => {
                                setMode("child");
                                setCC(firstGap.c.cc);
                                setArea(firstGap.s.domain);
                                setNode(firstGap.s.id);
                                requestAnimationFrame(() =>
                                    document.getElementById("response-" + firstGap.c.cc + "-" + firstGap.s.id)?.focus(),
                                );
                            }}
                        >
                            First blank in section
                        </Button>
                    )}
                </div>
                <div className="grid gap-3 text-xs font-medium text-ink-2 md:grid-cols-2">
                    <label>
                        Campus and section
                        <select
                            className={inputCls + " mt-1"}
                            value={sectionId}
                            onChange={(e) => {
                                setSection(e.target.value);
                                setCC(0);
                            }}
                        >
                            {[...sections].map(([key, name]) => (
                                <option key={key} value={key}>
                                    {name}
                                </option>
                            ))}
                        </select>
                    </label>
                    {mode !== "skill" && (
                        <label>
                            Student
                            <select className={inputCls + " mt-1"} value={child.cc} onChange={(e) => setCC(Number(e.target.value))}>
                                {children.map((r) => (
                                    <option key={r.cc} value={r.cc}>
                                        {r.name} · {r.cc} · {Object.values(r.cells).filter((c) => c.value).length}/
                                        {Object.keys(r.cells).length}
                                    </option>
                                ))}
                            </select>
                        </label>
                    )}
                    {mode === "skill" && (
                        <label>
                            Skill
                            <select
                                className={inputCls + " mt-1"}
                                value={skill.id}
                                onChange={(e) => setNode(Number(e.target.value))}
                            >
                                {skills.map((s) => (
                                    <option key={s.id} value={s.id}>
                                        {skillTitle(s)}
                                    </option>
                                ))}
                            </select>
                        </label>
                    )}
                </div>
            </Panel>
            <div className={mode === "preview" ? "" : "grid items-start gap-4 lg:grid-cols-[240px_1fr]"}>
                {mode !== "preview" && (
                    <Panel className="mb-3 space-y-0.5 p-2 lg:sticky lg:top-20">
                        <h2 className="px-3 py-2 text-xs font-semibold uppercase tracking-wider text-ink-3">Learning areas</h2>
                        <div className="flex gap-1 overflow-x-auto lg:block">
                            {areas.map((a) => {
                                const cells = (mode === "skill" ? children : [child]).flatMap((c) =>
                                    fields.filter((f) => f.domain === a && c.cells[f.id]).map((f) => c.cells[f.id]),
                                );
                                return (
                                    <button
                                        key={a}
                                        aria-pressed={domain === a}
                                        onClick={() => {
                                            setArea(a);
                                            setNode(0);
                                        }}
                                        className={
                                            "flex shrink-0 items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-left text-sm lg:w-full " +
                                            (domain === a ? "bg-brand-tint font-semibold text-brand" : "text-ink-2 hover:bg-fill")
                                        }
                                    >
                                        {a}
                                        <span className="text-xs tabular-nums">
                                            {cells.filter((c) => c.value).length}/{cells.length}
                                        </span>
                                    </button>
                                );
                            })}
                        </div>
                    </Panel>
                )}
                <Panel className="min-w-0">
                    <div className="sticky top-0 z-10 space-y-1 rounded-t-xl border-b border-line bg-canvas px-4 py-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <h2 className="font-semibold">
                                {mode === "skill"
                                    ? domain + " · " + skillTitle(skill)
                                    : child.name + " · " + (mode === "preview" ? "Statement" : domain)}
                            </h2>
                            <span className="text-xs text-ink-2" role="status">
                                {busy ? "Saving…" : notice} · {score(targets)} filled · {targets.filter((t) => t.cell.final).length}{" "}
                                approved
                            </span>
                        </div>
                        <p className="text-xs text-ink-2">
                            {mode === "skill" && skill.kind === "rating"
                                ? "1 EXC · Exceeding　 2 EXP · Expecting　 3 EMG · Emerging"
                                : "EXC · Exceeding　 EXP · Expecting　 EMG · Emerging"}
                        </p>
                        {mode === "preview" ? (
                            <p className="text-xs text-ink-2">Working preview of your assigned fields, including drafts.</p>
                        ) : checker && waiting.length > 0 ? (
                            <Button
                                size="sm"
                                disabled={busy}
                                onClick={() => {
                                    if (window.confirm("Approve all " + waiting.length + " saved responses shown here?"))
                                        void commit("approve", waiting);
                                }}
                            >
                                Approve shown ({waiting.length})
                            </Button>
                        ) : (
                            <p className="text-xs text-ink-2">
                                {admin
                                    ? "Open history to review earlier responses."
                                    : "Leave unobserved skills blank. Approved responses are locked for makers."}
                            </p>
                        )}
                        {error && (
                            <p role="alert" className="text-sm text-warn">
                                {error}
                            </p>
                        )}
                    </div>
                    {targets.map((t, i) => {
                        const { child: c, skill: s, cell: v } = t;
                        const preview = mode === "preview";
                        const id = "response-" + c.cc + "-" + s.id;
                        const prev = targets[i - 1]?.skill;
                        return (
                            <div key={id}>
                                {preview && prev?.page !== s.page && (
                                    <h3 className="bg-fill px-4 py-3 font-semibold">Page {s.page}</h3>
                                )}
                                {preview && prev?.domain !== s.domain && (
                                    <h4 className="px-4 pt-4 text-sm font-semibold text-brand">{s.domain}</h4>
                                )}
                                <div
                                    id={id}
                                    tabIndex={0}
                                    className="scroll-mt-36 border-b border-line px-4 py-3 text-sm focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand"
                                    onKeyDown={(e) => {
                                        if (
                                            e.currentTarget === e.target &&
                                            mode === "skill" &&
                                            !locked(t) &&
                                            s.kind === "rating" &&
                                            ["1", "2", "3"].includes(e.key)
                                        ) {
                                            e.preventDefault();
                                            void commit("save", [t], data.ratings[Number(e.key) - 1]);
                                        }
                                    }}
                                >
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <div className="min-w-40 flex-1">
                                            <p className="font-medium">{mode === "skill" ? c.name : skillTitle(s)}</p>
                                            <p className="text-xs text-ink-3">
                                                {mode === "skill" ? c.cc + " · " : ""}
                                                {v.final ? "Approved" : v.value ? "Draft" : "Blank"}
                                                {legacyTracing(t) && <span className="font-semibold text-warn"> · Confirm individual letters</span>}
                                            </p>
                                        </div>
                                        {preview || locked(t) ? (
                                            <strong className="max-w-full whitespace-pre-wrap break-words" dir="auto">
                                                {v.value || "—"}
                                            </strong>
                                        ) : (
                                            <div className="flex max-w-full flex-wrap items-center gap-1">
                                                {s.kind === "rating" ? (
                                                    data.ratings.map((r, j) => (
                                                        <Button
                                                            key={r}
                                                            title={ratingLabels[r] + " (" + (j + 1) + ")"}
                                                            aria-pressed={v.value === r}
                                                            disabled={busy}
                                                            size="sm"
                                                            variant={v.value === r ? "primary" : "secondary"}
                                                            onClick={() => commit("save", [t], r)}
                                                        >
                                                            {r}
                                                        </Button>
                                                    ))
                                                ) : (
                                                    <button
                                                        disabled={busy}
                                                        className="max-w-full whitespace-pre-wrap break-words rounded-md bg-fill px-3 py-2 text-left font-medium"
                                                        dir="auto"
                                                        onClick={() => {
                                                            setError("");
                                                            setEditor(t);
                                                        }}
                                                    >
                                                        {v.value ||
                                                            (s.kind === "text"
                                                                ? "Add note"
                                                                : s.kind === "promotion"
                                                                  ? "Select status"
                                                                  : isTracing(s) ? "Select letters" : "Set range")}
                                                    </button>
                                                )}
                                                {v.value && (
                                                    <Button
                                                        disabled={busy}
                                                        size="sm"
                                                        variant="ghost"
                                                        onClick={() => {
                                                            if (s.kind !== "text" || window.confirm("Clear this note?"))
                                                                void commit("save", [t], "");
                                                        }}
                                                    >
                                                        Clear
                                                    </Button>
                                                )}
                                            </div>
                                        )}
                                        {!preview && checker && v.value && !v.final && !legacyTracing(t) && (
                                            <Button disabled={busy} size="sm" onClick={() => commit("approve", [t])}>
                                                Approve
                                            </Button>
                                        )}
                                        {!preview && (admin || checker) && locked(t) && (
                                            <Button
                                                disabled={busy}
                                                size="sm"
                                                onClick={() => {
                                                    setError("");
                                                    setEditor(t);
                                                }}
                                            >
                                                Override
                                            </Button>
                                        )}
                                    </div>
                                    {admin && !!v.history?.length && (
                                        <details className="mt-2 text-xs text-ink-2">
                                            <summary className="cursor-pointer">History ({v.history.length})</summary>
                                            {v.history.map((h) => (
                                                <p key={h.revision} className="mt-1 break-words">
                                                    {h.actor} · {h.role} · {new Date(h.at).toLocaleString()} ·{" "}
                                                    {h.value || "Cleared"} · {h.final ? "Approved" : "Draft"} {h.reason}
                                                </p>
                                            ))}
                                        </details>
                                    )}
                                </div>
                            </div>
                        );
                    })}
                </Panel>
            </div>
            {editor && (
                <EvaluationEditor
                    target={editor}
                    error={error}
                    data={data}
                    correction={locked(editor)}
                    busy={busy}
                    onClose={() => {
                        setEditor(undefined);
                        setError("");
                    }}
                    onSave={(v, reason) => commit(locked(editor) ? "correct" : "save", [editor], v, reason)}
                />
            )}
        </div>
    );
}

function EvaluationOverview({ data, open }: {
    data: Evaluation;
    open: (student: Evaluation["rows"][number], domain: string) => void;
}) {
    const [query, setQuery] = useState("");
    const [section, setSection] = useState("");
    const areas = [...new Set(data.fields.map(f => f.domain))].map(domain => ({
        domain, skills: data.fields.filter(f => f.domain === domain),
    }));
    const sections = new Map(data.rows.map(r => [r.sectionKey, r.campus + " · " + r.section]));
    const students = data.rows.filter(s => (!section || s.sectionKey === section) &&
        (s.cc + " " + s.name).toLowerCase().includes(query.trim().toLowerCase()));
    return <>
        <div className="grid gap-3 sm:grid-cols-2">
            <input type="search" aria-label="Find student" className={inputCls} placeholder="Student name or C.C. #" value={query} onChange={e => setQuery(e.target.value)} />
            <select className={inputCls} aria-label="Campus and section" value={section} onChange={e => setSection(e.target.value)}>
                <option value="">All campuses and sections</option>
                {[...sections].map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
        </div>
        <p className="text-sm text-ink-2">{students.length} students · Select an area to review responses, view history or override an entry.</p>
        <Panel className="max-h-[65vh] overflow-auto">
            <table className="w-full border-separate border-spacing-0 text-left text-sm">
                <thead className="sticky top-0 z-20 bg-white"><tr>
                    <th scope="col" className="sticky left-0 z-10 min-w-40 border-b border-r border-line bg-white p-3">Student</th>
                    {areas.map(a => <th key={a.domain} scope="col" className="min-w-40 border-b border-line p-3 text-center">{a.domain}</th>)}
                </tr></thead>
                <tbody>{students.map(s => <tr key={s.cc}>
                    <th scope="row" className="sticky left-0 z-10 border-b border-r border-line bg-white p-3">
                        {s.name}<span className="block text-xs font-normal text-ink-2">C.C. # {s.cc} · {s.campus} {s.section}</span>
                    </th>
                    {areas.map(a => {
                        const cells = a.skills.map(f => s.cells[f.id]).filter(Boolean);
                        const count = cells.filter(c => c.value).length;
                        return <td key={a.domain} className="border-b border-line p-1 text-center">
                            {!cells.length ? "N/A" : <button type="button" onClick={() => open(s,a.domain)}
                                className="w-full rounded-lg p-2 tabular-nums hover:bg-brand-tint">
                                <strong>{count} / {cells.length}</strong> entered
                                <span className="block text-xs text-ink-2">{cells.filter(c => c.final).length} final</span>
                            </button>}
                        </td>;
                    })}
                </tr>)}</tbody>
            </table>
        </Panel>
    </>;
}
