"use client";

import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { AlertTriangle, ArrowLeft, ChevronDown, ChevronRight, Copy, GripVertical, Loader2, Plus, Search, Trash2, Undo2 } from "lucide-react";
import toast from "react-hot-toast";
import { useSubjectsAccess } from "@/hooks/use-subjects-access";
import {
    GRADING_LABEL,
    SUBJECT_TYPE_LABEL,
    examUsageLines,
    subjectErrMsg,
    subjectTreesService,
    type CatalogueSubject,
    type Choice,
    type ElectivesView,
    type GradingKind,
    type MissingFromSister,
    type NestedNode,
    type NodeCode,
    type NodeSettings,
    type SpreadResult,
    type SubjectType,
    type TreeDetail,
    type TreeNode,
} from "@/lib/subject-trees.service";

const btn = "inline-flex h-9 items-center gap-2 rounded-xl px-3 text-sm font-semibold disabled:opacity-50";
const btnGhost = `${btn} border border-zinc-200 text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800`;
const btnPrimary = `${btn} bg-indigo-600 text-white hover:bg-indigo-700`;
const input = "h-9 w-full rounded-xl border border-zinc-200 bg-white px-3 text-sm dark:border-zinc-700 dark:bg-zinc-900";
const card = "rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900";
const chip = "inline-flex items-center rounded-md px-1.5 py-0.5 text-[11px] font-semibold";

const todayKey = () => new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 10);
const bySort = (a: TreeNode, b: TreeNode) => a.sort_order - b.sort_order || a.id - b.id;

type Zone = "before" | "after" | "inside";

/** Everything a row needs from the page. */
type RowCtx = {
    selected: number | null;
    select: (id: number) => void;
    collapsed: Set<number>;
    toggle: (id: number) => void;
    canEdit: boolean;
    addingUnder: number | null;
    openAdd: (parentId: number | null) => void;
    renderAdd: (parentId: number) => React.ReactNode;
    remove: (n: TreeNode) => void;
    dragId: number | null;
    setDragId: (id: number | null) => void;
    hover: { id: number; zone: Zone } | null;
    setHover: (h: { id: number; zone: Zone } | null) => void;
    drop: (targetId: number, zone: Zone) => void;
};

/**
 * TAFSD-736: one class's subjects for a year. Built for one admin who sets
 * classes up once a year (15 Dec): no template on screen. Every change here can
 * go to the other classes of the segment too (the bar at the top, all ticked
 * by default); ticking every class keeps the hidden segment template in step.
 * Subjects are added from one search box, moved and nested by dragging, and a
 * subject shows three basic settings with the rest folded away.
 */
export default function SubjectTreePage() {
    const params = useParams<{ id: string }>();
    const router = useRouter();
    const id = Number(params.id);
    const access = useSubjectsAccess();
    const canEdit = access.can("trees.manage");
    const [detail, setDetail] = useState<TreeDetail | null>(null);
    const [loading, setLoading] = useState(true);
    const [selected, setSelected] = useState<number | null>(null);
    const [tab, setTab] = useState<"tree" | "electives">("tree");
    const [collapsed, setCollapsed] = useState<Set<number>>(new Set());
    const [addingUnder, setAddingUnder] = useState<number | null>(null);
    const [unticked, setUnticked] = useState<Set<number>>(new Set());
    const [dragId, setDragId] = useState<number | null>(null);
    const [hover, setHover] = useState<{ id: number; zone: Zone } | null>(null);
    const [missing, setMissing] = useState<MissingFromSister[]>([]);
    const [reviewing, setReviewing] = useState<{ sister: MissingFromSister; fromBanner: boolean } | null>(null);
    const [choosing, setChoosing] = useState(false);
    const panelRef = useRef<HTMLDivElement>(null);

    const load = useCallback(async () => {
        setLoading(true);
        try {
            setDetail(await subjectTreesService.get(id));
        } catch (err) {
            toast.error(subjectErrMsg(err, "Couldn't load the class"));
        } finally {
            setLoading(false);
        }
    }, [id]);

    useEffect(() => {
        void load();
    }, [load]);

    // TAFSD-783: what the other classes of the segment have that this one doesn't; again after every change.
    useEffect(() => {
        if (!detail || detail.tree.kind !== "CLASS" || !canEdit) {
            setMissing([]);
            return;
        }
        let stale = false;
        subjectTreesService
            .missingFromSisters(detail.tree.id)
            .then((m) => { if (!stale) setMissing(m); })
            .catch(() => { if (!stale) setMissing([]); });
        return () => { stale = true; };
    }, [detail, canEdit]);

    if (loading && !detail) {
        return <div className="flex items-center gap-2 p-6 text-sm text-zinc-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</div>;
    }
    if (!detail) return <div className="p-6 text-sm text-zinc-500">Not found.</div>;

    const t = detail.tree;
    const isClass = t.kind === "CLASS";
    const here = isClass ? (t.class?.description ?? "this class") : `${t.segment?.name} template`;
    const others = isClass ? detail.other_classes : [];
    const also = others.filter((o) => !unticked.has(o.tree_id));
    const alsoIds = also.map((o) => o.tree_id);
    const alsoNames = also.map((o) => o.class?.description ?? `#${o.tree_id}`);
    const live = detail.nodes.filter((n) => !n.is_removed);
    const removed = detail.nodes.filter((n) => n.is_removed);
    const node = live.find((n) => n.id === selected) ?? null;
    const visible = (ns: NestedNode[]): NestedNode[] => ns.filter((n) => !n.is_removed).map((n) => ({ ...n, children: visible(n.children) }));
    const nested = visible(detail.nested);

    /** Runs a change, then says where it went and where it could not. */
    const act = async (p: Promise<SpreadResult | TreeDetail>, verb: string) => {
        try {
            const r: SpreadResult = await p;
            setDetail(r);
            const done = r.spread?.done ?? [];
            toast.success(done.length ? `${verb} in ${[here, ...done].join(", ")}` : verb);
            if (r.spread?.skipped.length) {
                const why = verb === "Added" ? "that class doesn't have the subject it goes under" : verb === "Moved" ? "that class doesn't have this subject, or the one it goes under" : "that class doesn't have this subject";
                toast(`Not changed in ${r.spread.skipped.join(", ")}: ${why}.`, { icon: "⚠️", duration: 6000 });
            }
            return r;
        } catch (err) {
            toast.error(subjectErrMsg(err, "Couldn't save"));
            return null;
        }
    };

    const add = async (body: NodeSettings & { subject_id?: number | null }) => {
        const r = await act(isClass ? subjectTreesService.addToClasses(t.id, alsoIds, body) : subjectTreesService.addNode(t.id, body), "Added");
        if (r && body.parent_id != null) setCollapsed((c) => { const x = new Set(c); x.delete(body.parent_id!); return x; });
        return !!r;
    };

    const save = (nodeId: number, body: NodeSettings) =>
        act(isClass ? subjectTreesService.updateInClasses(nodeId, alsoIds, body) : subjectTreesService.updateNode(nodeId, body), "Saved").then((r) => !!r);

    const remove = async (n: TreeNode) => {
        const kids = live.filter((x) => x.parent_id === n.id).length;
        const where = isClass && alsoNames.length ? `${here} and ${alsoNames.join(", ")}` : here;
        // TAFSD-769: exams are built on these rows; say which ones a remove touches.
        let usage = "";
        try {
            const u = await subjectTreesService.nodeExamUsage(n.id, isClass ? alsoIds : undefined);
            if (u.runs.length) {
                usage =
                    `\n\n${u.runs.length === 1 ? "An exam uses" : `${u.runs.length} exams use`} it:\n${examUsageLines(u)}` +
                    "\n\nIt will be hidden from them: off their grids, timetables and marks totals. Their saved dates and marks for it are kept and come back if you restore it.";
            }
        } catch {
            usage = "\n\nCouldn't check which exams use it.";
        }
        if (!confirm(`Remove ${n.label}${kids ? ` and the ${kids} part(s) under it` : ""} from ${where}?${usage}`)) return;
        const r = await act(isClass ? subjectTreesService.removeFromClasses(n.id, alsoIds) : subjectTreesService.removeNode(n.id), "Removed");
        if (r && selected === n.id) setSelected(null);
    };

    const insideOf = (nid: number) => {
        const out = new Set<number>([nid]);
        let grew = true;
        while (grew) {
            grew = false;
            for (const x of detail.nodes) if (x.parent_id != null && out.has(x.parent_id) && !out.has(x.id)) { out.add(x.id); grew = true; }
        }
        return out;
    };

    const drop = (targetId: number, zone: Zone) => {
        const moving = dragId;
        setDragId(null);
        setHover(null);
        if (moving == null || moving === targetId) return;
        const target = live.find((n) => n.id === targetId);
        if (!target) return;
        let parentId: number | null;
        let afterId: number | null;
        if (zone === "inside") {
            parentId = target.id;
            afterId = live.filter((n) => n.parent_id === target.id && n.id !== moving).sort(bySort).at(-1)?.id ?? null;
        } else {
            parentId = target.parent_id;
            const sibs = live.filter((n) => n.parent_id === parentId && n.id !== moving).sort(bySort);
            const i = sibs.findIndex((s) => s.id === target.id);
            afterId = zone === "after" ? target.id : i > 0 ? sibs[i - 1].id : null;
        }
        if (parentId != null && insideOf(moving).has(parentId)) {
            toast.error("A subject can't go inside itself.");
            return;
        }
        if (zone === "inside") setCollapsed((c) => { const x = new Set(c); x.delete(target.id); return x; });
        void act(subjectTreesService.moveInClasses(moving, isClass ? alsoIds : undefined, { parent_id: parentId, after_id: afterId }), "Moved");
    };

    const select = (nid: number) => {
        setSelected(nid);
        setTimeout(() => {
            if (panelRef.current && window.innerWidth < 1024) panelRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
        }, 50);
    };

    const removeTree = async () => {
        // TAFSD-769: a tree with exams can't be deleted; say which before asking.
        try {
            const u = await subjectTreesService.treeExamUsage(t.id);
            if (u.runs.length) {
                alert(`${here}'s subjects can't be deleted: ${u.runs.length === 1 ? "an exam is" : `${u.runs.length} exams are`} built on them.\n${examUsageLines(u)}\n\nDelete ${u.runs.length === 1 ? "it" : "them"} in Exams first.`);
                return;
            }
        } catch {
            // The delete itself refuses a tree with exams.
        }
        if (!confirm(`Delete all of ${here}'s ${t.academic_year} subjects? You can set the class up again afterwards.`)) return;
        try {
            await subjectTreesService.deleteTree(t.id);
            toast.success("Deleted");
            router.push("/subjects");
        } catch (err) {
            toast.error(subjectErrMsg(err, "Couldn't delete it"));
        }
    };

    const ctx: RowCtx = {
        selected,
        select,
        collapsed,
        toggle: (nid) => setCollapsed((s) => { const x = new Set(s); if (x.has(nid)) x.delete(nid); else x.add(nid); return x; }),
        canEdit,
        addingUnder,
        openAdd: (pid) => setAddingUnder(pid),
        renderAdd: (pid) => (
            <AddBox
                parent={live.find((n) => n.id === pid) ?? null}
                existing={live.filter((n) => n.parent_id === pid)}
                onAdd={add}
                onClose={() => setAddingUnder(null)}
                autoFocus
            />
        ),
        remove: (n) => void remove(n),
        dragId,
        setDragId,
        hover,
        setHover,
        drop,
    };

    return (
        <div className="space-y-5 p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                    <Link href="/subjects" className="inline-flex items-center gap-1 text-sm font-semibold text-zinc-500 hover:text-zinc-800">
                        <ArrowLeft className="h-4 w-4" /> All classes
                    </Link>
                    <h1 className="mt-1 text-2xl font-black tracking-tight text-zinc-900 dark:text-zinc-50">
                        {here} <span className="text-zinc-400">· {t.academic_year}</span>
                    </h1>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                {isClass && canEdit && others.length > 0 && tab === "tree" && (
                    <div className="relative">
                        <button onClick={() => setChoosing((c) => !c)} className={btnGhost}>
                            <Copy className="h-4 w-4" /> Copy from another class
                        </button>
                        {choosing && (
                            <div className="absolute right-0 z-20 mt-1 w-64 rounded-xl border border-zinc-200 bg-white p-1 shadow-lg dark:border-zinc-700 dark:bg-zinc-900">
                                {others.map((o) => {
                                    const m = missing.find((x) => x.tree_id === o.tree_id);
                                    const n = m ? m.items.filter((i) => !i.removed_here).length : 0;
                                    const name = o.class?.description ?? `#${o.tree_id}`;
                                    return (
                                        <button
                                            key={o.tree_id}
                                            disabled={!m}
                                            onClick={() => { if (m) { setChoosing(false); setReviewing({ sister: m, fromBanner: false }); } }}
                                            className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm hover:bg-zinc-50 disabled:cursor-default disabled:text-zinc-400 disabled:hover:bg-transparent dark:hover:bg-zinc-800"
                                        >
                                            <span className="font-semibold">{name}</span>
                                            <span className="text-xs">{m ? `${n} to copy` : "nothing new"}</span>
                                        </button>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                )}
                {isClass && (
                    <div className="flex rounded-xl border border-zinc-200 p-1 dark:border-zinc-700">
                        {(["tree", "electives"] as const).map((k) => (
                            <button
                                key={k}
                                onClick={() => setTab(k)}
                                className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${tab === k ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900" : "text-zinc-600 dark:text-zinc-300"}`}
                            >
                                {k === "tree" ? "Subjects" : "Who takes electives"}
                            </button>
                        ))}
                    </div>
                )}
                </div>
            </div>

            {tab === "electives" && isClass ? (
                <ElectivesTab detail={detail} canEdit={access.can("electives.manage")} />
            ) : (
                <>
                    {canEdit && others.length > 0 && (
                        <div className="sticky top-2 z-10 rounded-2xl border border-indigo-200 bg-indigo-50 px-4 py-3 shadow-sm dark:border-indigo-900 dark:bg-indigo-950/60">
                            <div className="flex flex-wrap items-center gap-2 text-sm">
                                <span className="font-semibold text-indigo-900 dark:text-indigo-100">Changes here also go to:</span>
                                {others.map((o) => {
                                    const on = !unticked.has(o.tree_id);
                                    return (
                                        <label
                                            key={o.tree_id}
                                            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-sm font-semibold ${on ? "border-indigo-400 bg-white text-indigo-700 dark:bg-indigo-900 dark:text-indigo-100" : "border-zinc-300 bg-transparent text-zinc-400 line-through"}`}
                                        >
                                            <input
                                                type="checkbox"
                                                checked={on}
                                                onChange={() => setUnticked((u) => { const x = new Set(u); if (x.has(o.tree_id)) x.delete(o.tree_id); else x.add(o.tree_id); return x; })}
                                                className="accent-indigo-600"
                                            />
                                            {o.class?.description ?? `#${o.tree_id}`}
                                        </label>
                                    );
                                })}
                                <span className="ml-1 flex gap-2 text-xs font-semibold">
                                    <button onClick={() => setUnticked(new Set())} className="text-indigo-700 hover:underline dark:text-indigo-300">All</button>
                                    <button onClick={() => setUnticked(new Set(others.map((o) => o.tree_id)))} className="text-indigo-700 hover:underline dark:text-indigo-300">Only {here}</button>
                                </span>
                            </div>
                        </div>
                    )}

                    {canEdit && isClass && missing.map((m) => {
                        // Only papers under subjects this class already has. Whole subjects
                        // a sister has (and this class may leave out on purpose) are left
                        // to "Copy from another class".
                        const ids = new Set(m.items.map((i) => i.source_node_id));
                        const n = m.items.filter((i) => !i.removed_here && i.parent_source_node_id != null && !ids.has(i.parent_source_node_id)).length;
                        if (!n) return null;
                        const from = m.class?.description ?? `#${m.tree_id}`;
                        return (
                            <div key={m.tree_id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-indigo-200 bg-white px-4 py-2.5 text-sm dark:border-indigo-900 dark:bg-zinc-900">
                                <span className="font-semibold text-indigo-900 dark:text-indigo-100">
                                    {from} has {n === 1 ? "1 paper" : `${n} papers`} that {here} doesn&apos;t.
                                </span>
                                <button onClick={() => setReviewing({ sister: m, fromBanner: true })} className={btnPrimary}>Review and add</button>
                            </div>
                        );
                    })}

                    {reviewing && (
                        <AddFromSisterDialog
                            sister={reviewing.sister}
                            fromBanner={reviewing.fromBanner}
                            here={here}
                            onClose={() => setReviewing(null)}
                            onAdd={async (ids) => {
                                try {
                                    const r = await subjectTreesService.addFromSister(t.id, reviewing.sister.tree_id, ids);
                                    setReviewing(null);
                                    setDetail(r);
                                    toast.success(`Added ${r.added} to ${here}`);
                                } catch (err) {
                                    toast.error(subjectErrMsg(err, "Couldn't add them"));
                                }
                            }}
                        />
                    )}

                    {detail.warnings.length > 0 && (
                        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
                            {detail.warnings.map((w, i) => (
                                <div key={i} className="flex items-center gap-2">
                                    <AlertTriangle className="h-4 w-4 shrink-0" />
                                    <button className="text-left hover:underline" onClick={() => w.node_id && select(w.node_id)}>{w.message}</button>
                                </div>
                            ))}
                        </div>
                    )}

                    <div className="grid gap-5 lg:grid-cols-5">
                        <div className={`${card} lg:col-span-3`}>
                            {canEdit && (
                                <div className="mb-3">
                                    <AddBox parent={null} existing={live.filter((n) => n.parent_id == null)} onAdd={add} />
                                </div>
                            )}
                            {nested.length === 0 ? (
                                <div className="py-8 text-center text-sm text-zinc-400">No subjects yet. Type a subject name above to add the first one.</div>
                            ) : (
                                <>
                                    {canEdit && <div className="mb-1 text-xs text-zinc-400">Drag <GripVertical className="inline h-3 w-3" /> to reorder. Drop on the middle of a subject to make it a part of that subject.</div>}
                                    <ul>
                                        {nested.map((n) => <NodeRow key={n.id} n={n} depth={0} ctx={ctx} />)}
                                    </ul>
                                </>
                            )}
                            {removed.length > 0 && canEdit && (
                                <div className="mt-4 border-t border-zinc-100 pt-3 text-xs text-zinc-500 dark:border-zinc-800">
                                    <span className="font-semibold">Removed from {here}:</span>{" "}
                                    {removed.map((n) => (
                                        <button key={n.id} onClick={() => void act(subjectTreesService.restoreNode(n.id), "Put back")} className="mr-2 inline-flex items-center gap-1 text-indigo-600 hover:underline">
                                            {n.label} <Undo2 className="h-3 w-3" />
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>
                        <div ref={panelRef} className="space-y-5 lg:col-span-2">
                            {node ? (
                                <NodePanel
                                    key={`${node.id}-${t.updated_at}-${JSON.stringify(node)}`}
                                    node={node}
                                    detail={detail}
                                    canEdit={canEdit}
                                    alsoNames={alsoNames}
                                    onClose={() => setSelected(null)}
                                    onSave={(body) => save(node.id, body)}
                                />
                            ) : (
                                <p className="rounded-2xl border border-dashed border-zinc-200 p-4 text-sm text-zinc-500 dark:border-zinc-700">
                                    Click a subject to change its name on the report card, who takes it, and whether it counts in the total.
                                </p>
                            )}
                            <details className={card}>
                                <summary className="cursor-pointer text-sm font-semibold text-zinc-600 dark:text-zinc-300">Class settings (rarely needed)</summary>
                                <div className="mt-3 space-y-4">
                                    <TreeSettings detail={detail} canEdit={canEdit} run={(p, ok) => act(p, ok ?? "Saved").then((r) => !!r)} />
                                    {canEdit && (
                                        <button onClick={() => void removeTree()} className={`${btnGhost} text-red-600`}>
                                            <Trash2 className="h-4 w-4" /> Delete all of {here}&apos;s subjects
                                        </button>
                                    )}
                                </div>
                            </details>
                        </div>
                    </div>
                </>
            )}
        </div>
    );
}

function NodeRow({ n, depth, ctx }: { n: NestedNode; depth: number; ctx: RowCtx }) {
    const open = !ctx.collapsed.has(n.id);
    const zone = ctx.hover?.id === n.id && ctx.dragId != null && ctx.dragId !== n.id ? ctx.hover.zone : null;
    const zoneOf = (e: React.DragEvent<HTMLDivElement>): Zone => {
        const r = e.currentTarget.getBoundingClientRect();
        const y = (e.clientY - r.top) / r.height;
        return y < 0.28 ? "before" : y > 0.72 ? "after" : "inside";
    };
    return (
        <li>
            <div
                draggable={ctx.canEdit}
                onDragStart={(e) => {
                    e.dataTransfer.effectAllowed = "move";
                    e.dataTransfer.setData("text/plain", String(n.id));
                    ctx.setDragId(n.id);
                }}
                onDragEnd={() => { ctx.setDragId(null); ctx.setHover(null); }}
                onDragOver={(e) => {
                    if (ctx.dragId == null) return;
                    e.preventDefault();
                    const z = zoneOf(e);
                    if (ctx.hover?.id !== n.id || ctx.hover.zone !== z) ctx.setHover({ id: n.id, zone: z });
                }}
                onDrop={(e) => { e.preventDefault(); ctx.drop(n.id, zoneOf(e)); }}
                className={`group relative flex items-center gap-1.5 rounded-xl py-1.5 pr-2 ${ctx.selected === n.id ? "bg-indigo-50 dark:bg-indigo-950/40" : "hover:bg-zinc-50 dark:hover:bg-zinc-800/50"} ${zone === "inside" ? "ring-2 ring-indigo-400" : ""} ${ctx.dragId === n.id ? "opacity-40" : ""}`}
                style={{ paddingLeft: 4 + depth * 24 }}
            >
                {zone === "before" && <div className="pointer-events-none absolute -top-0.5 left-2 right-2 h-1 rounded bg-indigo-500" />}
                {zone === "after" && <div className="pointer-events-none absolute -bottom-0.5 left-2 right-2 h-1 rounded bg-indigo-500" />}
                {ctx.canEdit && <GripVertical className="h-4 w-4 shrink-0 cursor-grab text-zinc-300 group-hover:text-zinc-500" />}
                <button onClick={() => ctx.toggle(n.id)} className={`h-5 w-5 shrink-0 text-zinc-400 ${n.children.length ? "" : "invisible"}`} aria-label={open ? "Fold" : "Unfold"}>
                    {open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                </button>
                <button onClick={() => ctx.select(n.id)} className="min-w-0 flex-1 text-left">
                    <span className="text-sm font-semibold text-zinc-800 dark:text-zinc-100">{n.label}</span>
                    <span className="ml-2 inline-flex flex-wrap gap-1 align-middle">
                        {n.codes.map((c) => <span key={c.board} className={`${chip} bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300`}>{c.code}</span>)}
                        {n.paper_code && <span className={`${chip} bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300`}>{n.paper_code}</span>}
                        {n.weight != null && <span className={`${chip} bg-violet-50 text-violet-700 dark:bg-violet-950 dark:text-violet-300`}>{n.weight}%</span>}
                        {!n.is_compulsory && <span className={`${chip} bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300`}>some students</span>}
                        {!n.counts_toward_total && <span className={`${chip} bg-zinc-100 text-zinc-500 dark:bg-zinc-800`}>not in total</span>}
                        {n.excluded_campus_ids.length > 0 && <span className={`${chip} bg-orange-50 text-orange-700 dark:bg-orange-950 dark:text-orange-300`}>off at {n.excluded_campus_ids.length} campus</span>}
                    </span>
                </button>
                {ctx.canEdit && (
                    <span className="flex shrink-0 items-center gap-0.5 opacity-0 group-hover:opacity-100">
                        <button title="Add a part under it" onClick={() => ctx.openAdd(n.id)} className="inline-flex items-center gap-1 rounded-lg px-1.5 py-1 text-xs font-semibold text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"><Plus className="h-3.5 w-3.5" /> part</button>
                        <button title="Remove" onClick={() => ctx.remove(n)} className="rounded-lg p-1 text-red-500 hover:bg-red-50 dark:hover:bg-red-950"><Trash2 className="h-4 w-4" /></button>
                    </span>
                )}
            </div>
            {ctx.addingUnder === n.id && <div className="my-1" style={{ paddingLeft: 28 + (depth + 1) * 24 }}>{ctx.renderAdd(n.id)}</div>}
            {open && n.children.length > 0 && (
                <ul>
                    {n.children.map((c) => <NodeRow key={c.id} n={c} depth={depth + 1} ctx={ctx} />)}
                </ul>
            )}
        </li>
    );
}

/**
 * One search box for adding: pick a subject, or create it if it isn't there.
 * Under a subject it can also add a part that exists only here (Paper 1, Practical).
 */
function AddBox({
    parent,
    existing,
    onAdd,
    onClose,
    autoFocus,
}: {
    parent: TreeNode | null;
    existing: TreeNode[];
    onAdd: (body: NodeSettings & { subject_id?: number | null }) => Promise<boolean>;
    onClose?: () => void;
    autoFocus?: boolean;
}) {
    const [q, setQ] = useState("");
    const [debounced, setDebounced] = useState("");
    const [hits, setHits] = useState<CatalogueSubject[]>([]);
    const [busy, setBusy] = useState(false);
    const [newType, setNewType] = useState<SubjectType>("ACADEMIC");

    useEffect(() => {
        const tm = setTimeout(() => setDebounced(q.trim()), 200);
        return () => clearTimeout(tm);
    }, [q]);

    useEffect(() => {
        let live = true;
        if (!debounced) {
            setHits([]);
            return;
        }
        subjectTreesService.catalogue(debounced).then((r) => live && setHits(r.filter((s) => s.is_active))).catch(() => undefined);
        return () => {
            live = false;
        };
    }, [debounced]);

    const there = new Set(existing.map((n) => n.subject_id).filter((x): x is number => x != null));
    const exact = hits.some((h) => h.name.toLowerCase() === q.trim().toLowerCase());
    const typing = q.trim() !== debounced;

    const finish = (ok: boolean) => {
        if (!ok) return;
        setQ("");
        onClose?.();
    };

    const addSubject = async (s: CatalogueSubject) => {
        setBusy(true);
        const extra = s.subject_type !== "ACADEMIC" ? { grading_kind: "REMARKS" as GradingKind, counts_toward_total: false } : {};
        finish(await onAdd({ parent_id: parent?.id ?? null, subject_id: s.id, ...extra }));
        setBusy(false);
    };

    const createAndAdd = async () => {
        if (hits.length && !confirm(`${hits.map((h) => h.name).join(", ")} already ${hits.length === 1 ? "exists" : "exist"}. Create a new subject "${q.trim().toUpperCase()}" anyway?`)) return;
        setBusy(true);
        try {
            const s = await subjectTreesService.createSubject({ name: q.trim(), subject_type: newType });
            await addSubject(s);
        } catch (err) {
            toast.error(subjectErrMsg(err, "Couldn't create the subject"));
        } finally {
            setBusy(false);
        }
    };

    const addPart = async () => {
        setBusy(true);
        finish(await onAdd({ parent_id: parent!.id, paper_name: q.trim() }));
        setBusy(false);
    };

    return (
        <div className="relative">
            <div className="relative">
                {busy ? <Loader2 className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 animate-spin text-indigo-500" /> : <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-zinc-400" />}
                <input
                    value={q}
                    autoFocus={autoFocus}
                    onChange={(e) => setQ(e.target.value)}
                    onKeyDown={(e) => {
                        if (e.key === "Escape") { setQ(""); onClose?.(); }
                    }}
                    placeholder={parent ? `Add a part to ${parent.label}: type a subject, or a name like Paper 1` : "Add a subject: type its name"}
                    className={`${input} pl-9 ${parent ? "" : "h-10 text-base"}`}
                />
                {onClose && !q && (
                    <button onClick={onClose} className="absolute right-2 top-2 text-xs font-semibold text-zinc-400 hover:text-zinc-700">Cancel</button>
                )}
            </div>
            {q.trim() && (
                <div className="absolute z-20 mt-1 w-full overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-lg dark:border-zinc-700 dark:bg-zinc-900">
                    {typing && !hits.length ? (
                        <div className="px-3 py-2 text-sm text-zinc-400">Searching…</div>
                    ) : (
                        <>
                            {hits.slice(0, 8).map((s) => (
                                <button
                                    key={s.id}
                                    disabled={busy || there.has(s.id)}
                                    onClick={() => void addSubject(s)}
                                    className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-indigo-50 disabled:cursor-not-allowed disabled:opacity-50 dark:hover:bg-indigo-950/40"
                                >
                                    <span className="font-semibold text-zinc-800 dark:text-zinc-100">{s.name}</span>
                                    <span className="text-xs text-zinc-400">{there.has(s.id) ? "already here" : SUBJECT_TYPE_LABEL[s.subject_type]}</span>
                                </button>
                            ))}
                            {parent && (
                                <button disabled={busy} onClick={() => void addPart()} className="flex w-full items-center gap-2 border-t border-zinc-100 px-3 py-2 text-left text-sm hover:bg-indigo-50 dark:border-zinc-800 dark:hover:bg-indigo-950/40">
                                    <Plus className="h-4 w-4 text-indigo-600" /> Add <b>&ldquo;{q.trim()}&rdquo;</b> as a part of {parent.label} (only here, e.g. a paper)
                                </button>
                            )}
                            {!exact && (
                                <div className="flex flex-wrap items-center gap-2 border-t border-zinc-100 px-3 py-2 text-sm dark:border-zinc-800">
                                    <button disabled={busy} onClick={() => void createAndAdd()} className="inline-flex items-center gap-2 font-semibold text-indigo-700 hover:underline dark:text-indigo-300">
                                        <Plus className="h-4 w-4" /> Create new subject &ldquo;{q.trim().toUpperCase()}&rdquo;
                                    </button>
                                    <span className="text-xs text-zinc-400">as</span>
                                    {(Object.keys(SUBJECT_TYPE_LABEL) as SubjectType[]).map((k) => (
                                        <button key={k} onClick={() => setNewType(k)} className={`rounded-md px-2 py-0.5 text-xs font-semibold ${newType === k ? "bg-indigo-600 text-white" : "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"}`}>
                                            {SUBJECT_TYPE_LABEL[k]}
                                        </button>
                                    ))}
                                </div>
                            )}
                        </>
                    )}
                </div>
            )}
        </div>
    );
}

type Form = {
    paper_name: string;
    sor_label: string;
    children_on_sor: "LISTED" | "ROLLED_UP";
    weight: string;
    counts_toward_parent: boolean;
    counts_toward_total: boolean;
    grading_kind: GradingKind;
    is_compulsory: boolean;
    option_group_id: string;
    short_code: string;
    paper_code: string;
    is_taught: boolean;
    codes: NodeCode[];
    excluded_campus_ids: number[];
};

const toForm = (n: TreeNode): Form => ({
    paper_name: n.paper_name ?? "",
    sor_label: n.sor_label ?? "",
    children_on_sor: n.children_on_sor,
    weight: n.weight == null ? "" : String(n.weight),
    counts_toward_parent: n.counts_toward_parent,
    counts_toward_total: n.counts_toward_total,
    grading_kind: n.grading_kind,
    is_compulsory: n.is_compulsory,
    option_group_id: n.option_group_id == null ? "" : String(n.option_group_id),
    short_code: n.short_code ?? "",
    paper_code: n.paper_code ?? "",
    is_taught: n.is_taught,
    codes: n.codes,
    excluded_campus_ids: n.excluded_campus_ids,
});

/** The form's changes as an API body (only what differs from the node). */
function diff(n: TreeNode, f: Form): NodeSettings {
    const a = toForm(n);
    const out: NodeSettings = {};
    const txt = (v: string) => (v.trim() ? v.trim() : null);
    if (f.paper_name !== a.paper_name) out.paper_name = txt(f.paper_name);
    if (f.sor_label !== a.sor_label) out.sor_label = txt(f.sor_label);
    if (f.children_on_sor !== a.children_on_sor) out.children_on_sor = f.children_on_sor;
    if (f.weight !== a.weight) out.weight = f.weight.trim() === "" ? null : Number(f.weight);
    if (f.counts_toward_parent !== a.counts_toward_parent) out.counts_toward_parent = f.counts_toward_parent;
    if (f.counts_toward_total !== a.counts_toward_total) out.counts_toward_total = f.counts_toward_total;
    if (f.grading_kind !== a.grading_kind) out.grading_kind = f.grading_kind;
    if (f.is_compulsory !== a.is_compulsory) out.is_compulsory = f.is_compulsory;
    if (f.option_group_id !== a.option_group_id) out.option_group_id = f.option_group_id ? Number(f.option_group_id) : null;
    if (f.short_code !== a.short_code) out.short_code = txt(f.short_code);
    if (f.paper_code !== a.paper_code) out.paper_code = txt(f.paper_code);
    if (f.is_taught !== a.is_taught) out.is_taught = f.is_taught;
    const codes = f.codes.filter((c) => c.board.trim() && c.code.trim());
    if (JSON.stringify(codes) !== JSON.stringify(a.codes)) out.codes = codes;
    if (JSON.stringify([...f.excluded_campus_ids].sort()) !== JSON.stringify([...a.excluded_campus_ids].sort())) out.excluded_campus_ids = f.excluded_campus_ids;
    return out;
}

/** Two big buttons for a yes/no or either/or choice. */
function Pick<T extends string | boolean>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
    return (
        <div className="flex gap-2">
            {options.map(([v, text]) => (
                <button
                    key={String(v)}
                    type="button"
                    onClick={() => onChange(v)}
                    className={`flex-1 rounded-xl border px-3 py-2 text-sm font-semibold ${value === v ? "border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-200" : "border-zinc-200 text-zinc-600 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300"}`}
                >
                    {text}
                </button>
            ))}
        </div>
    );
}

function NodePanel({
    node,
    detail,
    canEdit,
    alsoNames,
    onClose,
    onSave,
}: {
    node: TreeNode;
    detail: TreeDetail;
    canEdit: boolean;
    alsoNames: string[];
    onClose: () => void;
    onSave: (body: NodeSettings) => Promise<boolean>;
}) {
    const [f, setF] = useState<Form>(() => toForm(node));
    const [saving, setSaving] = useState(false);
    const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => ({ ...x, [k]: v }));
    const changes = diff(node, f);
    const dirty = Object.keys(changes).length > 0;
    const hasChildren = detail.nodes.some((x) => x.parent_id === node.id && !x.is_removed);
    const parent = detail.nodes.find((x) => x.id === node.parent_id);
    const label = (text: string) => <div className="mb-1 text-xs font-semibold text-zinc-500">{text}</div>;
    const moreChanged = Object.keys(changes).some((k) => !["sor_label", "paper_name", "is_compulsory", "counts_toward_total"].includes(k));

    const save = async () => {
        setSaving(true);
        await onSave(changes);
        setSaving(false);
    };

    return (
        <div className={`${card} space-y-4`}>
            <div className="flex items-start justify-between gap-2">
                <div>
                    <div className="text-lg font-bold text-zinc-900 dark:text-zinc-50">{node.label}</div>
                    {parent && <div className="text-xs text-zinc-500">Part of {parent.label}</div>}
                    {node.subject_active === false && <div className="text-xs font-semibold text-red-600">This subject is switched off.</div>}
                </div>
                <button onClick={onClose} className="text-sm text-zinc-400 hover:text-zinc-700">Close</button>
            </div>

            <fieldset disabled={!canEdit} className="space-y-4">
                {node.subject_id == null && (
                    <div>{label("Name")}<input value={f.paper_name} onChange={(e) => set("paper_name", e.target.value)} className={input} /></div>
                )}
                <div>
                    {label("Name on the report card")}
                    <input value={f.sor_label} onChange={(e) => set("sor_label", e.target.value)} placeholder={node.name} className={input} />
                </div>
                <div>
                    {label("Who takes it")}
                    <Pick value={f.is_compulsory} options={[[true, "Everyone in the class"], [false, "Some students"]]} onChange={(v) => set("is_compulsory", v)} />
                    {!f.is_compulsory && <div className="mt-1 text-[11px] text-zinc-400">Tick who takes it on the Who takes electives tab.</div>}
                </div>
                <div>
                    {label("Counts in the total marks?")}
                    <Pick value={f.counts_toward_total} options={[[true, "Yes"], [false, "No"]]} onChange={(v) => set("counts_toward_total", v)} />
                </div>

                <details open={moreChanged || undefined} className="rounded-xl border border-zinc-100 px-3 py-2 dark:border-zinc-800">
                    <summary className="cursor-pointer text-sm font-semibold text-zinc-600 dark:text-zinc-300">More settings</summary>
                    <div className="mt-3 space-y-3">
                        {hasChildren && (
                            <div>
                                {label("Its parts on the report card")}
                                <Pick value={f.children_on_sor} options={[["LISTED", "Each part on its own line"], ["ROLLED_UP", "One line for the subject"]]} onChange={(v) => set("children_on_sor", v)} />
                            </div>
                        )}
                        {node.parent_id != null && (
                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    {label(`Share of ${parent?.label ?? "its subject"} (%)`)}
                                    <input type="number" min={0} max={100} step="0.01" value={f.weight} onChange={(e) => set("weight", e.target.value)} placeholder="equal share" className={input} />
                                </div>
                                <label className="mt-5 flex items-center gap-2 text-sm">
                                    <input type="checkbox" checked={f.counts_toward_parent} onChange={(e) => set("counts_toward_parent", e.target.checked)} /> Adds to {parent?.label ?? "its subject"}&apos;s marks
                                </label>
                            </div>
                        )}
                        <div>
                            {label("Graded with")}
                            <Pick value={f.grading_kind} options={(Object.keys(GRADING_LABEL) as GradingKind[]).map((k) => [k, GRADING_LABEL[k]])} onChange={(v) => set("grading_kind", v)} />
                        </div>
                        {!f.is_compulsory && detail.option_groups.length > 0 && (
                            <div>
                                {label("Option group")}
                                <select value={f.option_group_id} onChange={(e) => set("option_group_id", e.target.value)} className={input}>
                                    <option value="">None</option>
                                    {detail.option_groups.map((g) => <option key={g.id} value={g.id}>{g.name} (pick {g.pick_count})</option>)}
                                </select>
                            </div>
                        )}
                        <div>
                            {label("Exam-board codes")}
                            <div className="space-y-2">
                                {f.codes.map((c, i) => (
                                    <div key={i} className="flex gap-2">
                                        <input value={c.board} onChange={(e) => set("codes", f.codes.map((x, j) => (j === i ? { ...x, board: e.target.value } : x)))} placeholder="Board (Cambridge)" className={input} />
                                        <input value={c.code} onChange={(e) => set("codes", f.codes.map((x, j) => (j === i ? { ...x, code: e.target.value } : x)))} placeholder="Code (1123)" className={input} />
                                        <button type="button" onClick={() => set("codes", f.codes.filter((_, j) => j !== i))} className="rounded-lg px-2 text-red-500 hover:bg-red-50"><Trash2 className="h-4 w-4" /></button>
                                    </div>
                                ))}
                                <button type="button" onClick={() => set("codes", [...f.codes, { board: f.codes.length ? "" : "Cambridge", code: "" }])} className="text-xs font-semibold text-indigo-600 hover:underline">+ Add a board code</button>
                            </div>
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                            <div>{label("Short code (timetable)")}<input value={f.short_code} onChange={(e) => set("short_code", e.target.value)} placeholder="MA" className={input} /></div>
                            <div>{label("Paper code")}<input value={f.paper_code} onChange={(e) => set("paper_code", e.target.value)} placeholder="2059/01" className={input} /></div>
                        </div>
                        <label className="flex items-center gap-2 text-sm">
                            <input type="checkbox" checked={f.is_taught} onChange={(e) => set("is_taught", e.target.checked)} /> Has its own teacher, periods and attendance
                        </label>
                        <div>
                            {label("Not taught at")}
                            <div className="flex flex-wrap gap-2">
                                {detail.campuses.map((c) => {
                                    const off = f.excluded_campus_ids.includes(c.id);
                                    return (
                                        <button
                                            key={c.id}
                                            type="button"
                                            onClick={() => set("excluded_campus_ids", off ? f.excluded_campus_ids.filter((x) => x !== c.id) : [...f.excluded_campus_ids, c.id])}
                                            className={`rounded-lg border px-2 py-1 text-xs font-semibold ${off ? "border-orange-300 bg-orange-50 text-orange-700" : "border-zinc-200 text-zinc-600 dark:border-zinc-700 dark:text-zinc-300"}`}
                                        >
                                            {c.campus_name}{off ? " · off" : ""}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    </div>
                </details>
            </fieldset>
            {canEdit && (
                <div className="space-y-2">
                    <div className="flex gap-2">
                        <button disabled={!dirty || saving} onClick={() => void save()} className={btnPrimary}>
                            {saving && <Loader2 className="h-4 w-4 animate-spin" />} Save
                        </button>
                        {dirty && <button onClick={() => setF(toForm(node))} className={btnGhost}>Undo changes</button>}
                    </div>
                    {dirty && alsoNames.length > 0 && <div className="text-xs text-zinc-500">Also saves in {alsoNames.join(", ")}.</div>}
                </div>
            )}
        </div>
    );
}

function TreeSettings({ detail, canEdit, run }: { detail: TreeDetail; canEdit: boolean; run: (p: Promise<TreeDetail>, ok?: string) => Promise<boolean> }) {
    const t = detail.tree;
    const [min, setMin] = useState(t.min_subjects == null ? "" : String(t.min_subjects));
    const [max, setMax] = useState(t.max_subjects == null ? "" : String(t.max_subjects));
    const [gName, setGName] = useState("");
    const [gPick, setGPick] = useState("1");
    const num = (v: string) => (v.trim() === "" ? null : Number(v));

    return (
        <div className={`${card} space-y-4`}>
            <div>
                <div className="text-sm font-bold text-zinc-800 dark:text-zinc-100">Subjects per student</div>
                <p className="text-xs text-zinc-500">Counts top-level subjects. Only warns: a student outside the range is flagged, never blocked.</p>
                <div className="mt-2 flex items-end gap-2">
                    <div><div className="text-xs text-zinc-500">Minimum</div><input disabled={!canEdit} type="number" min={0} value={min} onChange={(e) => setMin(e.target.value)} className={`${input} w-24`} /></div>
                    <div><div className="text-xs text-zinc-500">Maximum</div><input disabled={!canEdit} type="number" min={0} value={max} onChange={(e) => setMax(e.target.value)} className={`${input} w-24`} /></div>
                    {canEdit && (num(min) !== t.min_subjects || num(max) !== t.max_subjects) && (
                        <button onClick={() => void run(subjectTreesService.updateTree(t.id, { min_subjects: num(min), max_subjects: num(max) }), "Saved")} className={btnPrimary}>Save</button>
                    )}
                </div>
            </div>
            <div>
                <div className="text-sm font-bold text-zinc-800 dark:text-zinc-100">Option groups</div>
                <p className="text-xs text-zinc-500">Electives grouped so a student picks exactly N (for example Science or Commerce, pick 1). Warns only.</p>
                <ul className="mt-2 space-y-1">
                    {detail.option_groups.map((g) => (
                        <li key={g.id} className="flex items-center justify-between text-sm">
                            <span>{g.name} · pick {g.pick_count}</span>
                            {canEdit && (
                                <button onClick={() => confirm(`Delete the option group ${g.name}?`) && void run(subjectTreesService.removeGroup(g.id), "Deleted")} className="text-xs font-semibold text-red-600 hover:underline">Delete</button>
                            )}
                        </li>
                    ))}
                    {!detail.option_groups.length && <li className="text-xs text-zinc-400">None.</li>}
                </ul>
                {canEdit && (
                    <div className="mt-2 flex gap-2">
                        <input value={gName} onChange={(e) => setGName(e.target.value)} placeholder="Group name" className={input} />
                        <input type="number" min={1} value={gPick} onChange={(e) => setGPick(e.target.value)} className={`${input} w-20`} />
                        <button
                            disabled={!gName.trim()}
                            onClick={async () => {
                                if (await run(subjectTreesService.addGroup(t.id, { name: gName.trim(), pick_count: Number(gPick) || 1 }), "Added")) setGName("");
                            }}
                            className={btnGhost}
                        >
                            Add
                        </button>
                    </div>
                )}
            </div>
        </div>
    );
}

function ElectivesTab({ detail, canEdit }: { detail: TreeDetail; canEdit: boolean }) {
    const [on, setOn] = useState(todayKey());
    const [campusIds, setCampusIds] = useState<number[]>([]);
    const [q, setQ] = useState("");
    const [debounced, setDebounced] = useState("");
    const [view, setView] = useState<ElectivesView | null>(null);
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState<string | null>(null);
    const [openCc, setOpenCc] = useState<number | null>(null);

    useEffect(() => {
        const t = setTimeout(() => setDebounced(q), 300);
        return () => clearTimeout(t);
    }, [q]);

    const load = useCallback(async () => {
        setLoading(true);
        try {
            setView(await subjectTreesService.electives(detail.tree.id, { campus_ids: campusIds, q: debounced, on }));
        } catch (err) {
            toast.error(subjectErrMsg(err, "Couldn't load electives"));
        } finally {
            setLoading(false);
        }
    }, [detail.tree.id, campusIds, debounced, on]);

    useEffect(() => {
        void load();
    }, [load]);

    const activeChoice = (choices: Choice[], nodeId: number) =>
        // TAFSD-778: ends_on is the day a choice stops counting.
        choices.find((c) => c.node_id === nodeId && c.starts_on <= on && (c.ends_on == null || c.ends_on > on));

    const toggle = async (cc: number, nodeId: number, choice: Choice | undefined) => {
        const key = `${cc}-${nodeId}`;
        setBusy(key);
        try {
            if (!choice) {
                await subjectTreesService.setChoice({ student_id: cc, node_id: nodeId, starts_on: on });
            } else if (choice.starts_on >= on) {
                if (!confirm("It starts on this day, so it will be removed as entered by mistake. Continue?")) return;
                await subjectTreesService.deleteChoice(choice.id);
            } else {
                await subjectTreesService.endChoice(choice.id, on);
            }
            await load();
        } catch (err) {
            toast.error(subjectErrMsg(err, "Couldn't save"));
        } finally {
            setBusy(null);
        }
    };

    const electives = view?.electives ?? [];
    const label = (id: number) => view?.nodes.find((n) => n.id === id)?.label ?? `#${id}`;

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-end gap-3">
                <div>
                    <div className="text-xs font-semibold text-zinc-500">As on</div>
                    <input type="date" value={on} onChange={(e) => e.target.value && setOn(e.target.value)} className={`${input} w-44`} />
                </div>
                <div>
                    <div className="text-xs font-semibold text-zinc-500">Campuses</div>
                    <div className="flex flex-wrap items-center gap-1.5">
                        {detail.campuses.map((c) => {
                            const on_ = campusIds.includes(c.id);
                            return (
                                <button key={c.id} onClick={() => setCampusIds(on_ ? campusIds.filter((x) => x !== c.id) : [...campusIds, c.id])}
                                    className={`h-9 rounded-xl border px-3 text-xs font-semibold ${on_ ? "border-indigo-400 bg-indigo-50 text-indigo-700" : "border-zinc-200 text-zinc-600 dark:border-zinc-700 dark:text-zinc-300"}`}>
                                    {c.campus_name}
                                </button>
                            );
                        })}
                        {campusIds.length > 0 && <button onClick={() => setCampusIds([])} className="text-xs font-semibold text-zinc-500 hover:underline">Clear</button>}
                    </div>
                </div>
                <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-zinc-400" />
                    <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, G.R. # or C.C. #" className={`${input} w-60 pl-9`} />
                </div>
            </div>
            <p className="text-xs text-zinc-500">
                Ticking a box starts the elective on the date above; unticking ends it on that date, so earlier attendance and results stay with it.
                Compulsory subjects need nothing here. For a whole class at once, with teaching groups, use{" "}
                <Link href={`/subjects/students?class_id=${detail.tree.class?.id ?? ""}&year=${detail.tree.academic_year}`} className="font-semibold text-indigo-600 hover:underline">Student subjects</Link>.
            </p>
            {!electives.length && !loading ? (
                <div className={`${card} text-sm text-zinc-500`}>This class has no electives. Mark a subject as elective in the Subjects tab first.</div>
            ) : (
                <div className="overflow-x-auto rounded-2xl border border-zinc-200 dark:border-zinc-800">
                    <table className="w-full text-sm">
                        <thead className="bg-zinc-50 text-left text-xs text-zinc-500 dark:bg-zinc-800/50">
                            <tr>
                                <th className="px-3 py-2">Student</th>
                                {electives.map((e) => (
                                    <th key={e.id} className="px-2 py-2 text-center font-semibold">
                                        {e.label}
                                        {e.option_group_id && <div className="font-normal text-zinc-400">{view?.option_groups.find((g) => g.id === e.option_group_id)?.name}</div>}
                                    </th>
                                ))}
                                <th className="px-3 py-2">Warnings</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                            {loading && !view ? (
                                <tr><td colSpan={electives.length + 2} className="px-3 py-6 text-center text-zinc-400">Loading…</td></tr>
                            ) : !view?.students.length ? (
                                <tr><td colSpan={electives.length + 2} className="px-3 py-6 text-center text-zinc-400">{q !== debounced ? "Typing…" : debounced ? `No student matches "${debounced}"` : "No enrolled students in this class."}</td></tr>
                            ) : view.students.map((s) => (
                                <Fragment key={s.cc}>
                                    <tr>
                                        <td className="px-3 py-2">
                                            <button onClick={() => setOpenCc(openCc === s.cc ? null : s.cc)} className="text-left">
                                                <div className="font-semibold text-zinc-800 dark:text-zinc-100">{s.full_name}</div>
                                                <div className="text-xs text-zinc-400">C.C. # {s.cc}{s.gr_number ? ` · ${s.gr_number}` : ""}{s.section ? ` · ${s.section}` : ""} · {s.choices.length} choice(s)</div>
                                            </button>
                                        </td>
                                        {electives.map((e) => {
                                            const offered = s.offered_elective_ids.includes(e.id);
                                            const c = activeChoice(s.choices, e.id);
                                            return (
                                                <td key={e.id} className="px-2 py-2 text-center">
                                                    {!offered ? <span className="text-xs text-zinc-300" title="Not offered at this student's campus">—</span> : busy === `${s.cc}-${e.id}` ? (
                                                        <Loader2 className="mx-auto h-4 w-4 animate-spin" />
                                                    ) : (
                                                        <input type="checkbox" disabled={!canEdit} checked={!!c} onChange={() => void toggle(s.cc, e.id, c)} title={c ? `Since ${c.starts_on}` : "Not taking it"} />
                                                    )}
                                                </td>
                                            );
                                        })}
                                        <td className="px-3 py-2 text-xs text-amber-700">{s.warnings.map((w) => w.message).join("; ")}</td>
                                    </tr>
                                    {openCc === s.cc && (
                                        <tr className="bg-zinc-50/60 dark:bg-zinc-800/30">
                                            <td colSpan={electives.length + 2} className="px-6 py-2">
                                                {!s.choices.length ? <span className="text-xs text-zinc-400">No electives recorded.</span> : (
                                                    <ul className="space-y-1 text-xs">
                                                        {s.choices.map((c) => (
                                                            <li key={c.id} className="flex items-center gap-3">
                                                                <span className="font-semibold">{label(c.node_id)}</span>
                                                                <span>{c.starts_on} → {c.ends_on ?? "now"}</span>
                                                                <span className="text-zinc-400">by {c.created_by ?? "—"}{c.ended_by ? `, ended by ${c.ended_by}` : ""}</span>
                                                                {canEdit && (
                                                                    <button onClick={async () => {
                                                                        if (!confirm("Delete this record? Only for a choice entered by mistake: it leaves no history.")) return;
                                                                        try { await subjectTreesService.deleteChoice(c.id); await load(); } catch (err) { toast.error(subjectErrMsg(err, "Couldn't delete it")); }
                                                                    }} className="text-red-600 hover:underline">Delete</button>
                                                                )}
                                                            </li>
                                                        ))}
                                                    </ul>
                                                )}
                                            </td>
                                        </tr>
                                    )}
                                </Fragment>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </div>
    );
}

/**
 * TAFSD-783: another class's subjects and papers this class lacks, grouped by
 * subject, ticked except what this class removed earlier (and, when opened from
 * the papers banner, whole missing subjects). A paper whose subject is missing
 * too brings the subject.
 */
function AddFromSisterDialog({ sister, fromBanner, here, onClose, onAdd }: { sister: MissingFromSister; fromBanner: boolean; here: string; onClose: () => void; onAdd: (ids: number[]) => Promise<void> }) {
    const items = sister.items;
    const byId = new Map(items.map((i) => [i.source_node_id, i]));
    // From the banner (papers only) a whole missing subject starts unticked; from
    // "Copy from another class" everything new starts ticked.
    const underMissingSubject = (i: (typeof items)[number]) => i.parent_source_node_id == null || byId.has(i.parent_source_node_id);
    const [ticked, setTicked] = useState<Set<number>>(() => new Set(items.filter((i) => !i.removed_here && !(fromBanner && underMissingSubject(i))).map((i) => i.source_node_id)));
    const [busy, setBusy] = useState(false);
    const from = sister.class?.description ?? `#${sister.tree_id}`;

    /** The topmost missing item above (or at) this one. */
    const rootOf = (i: (typeof items)[number]) => {
        let cur = i;
        while (cur.parent_source_node_id != null && byId.has(cur.parent_source_node_id)) cur = byId.get(cur.parent_source_node_id)!;
        return cur;
    };
    /** Grouped by subject: a missing subject heads its own group; papers of a subject this class has go under its name. */
    const groups: { key: string; head: (typeof items)[number] | null; title: string; rows: (typeof items)[number][] }[] = [];
    for (const i of items) {
        const r = rootOf(i);
        const key = r.parent_source_node_id == null ? `s${r.source_node_id}` : `p${r.parent_source_node_id}`;
        let g = groups.find((x) => x.key === key);
        if (!g) {
            g = { key, head: r.parent_source_node_id == null ? r : null, title: r.parent_source_node_id == null ? r.label : (r.parent_label ?? ""), rows: [] };
            groups.push(g);
        }
        if (i !== g.head) g.rows.push(i);
    }

    const toggle = (id: number) =>
        setTicked((prev) => {
            const next = new Set(prev);
            if (next.has(id)) {
                // Unticking a subject unticks what goes under it.
                const drop = new Set([id]);
                let grew = true;
                while (grew) {
                    grew = false;
                    for (const i of items) if (i.parent_source_node_id != null && drop.has(i.parent_source_node_id) && !drop.has(i.source_node_id)) { drop.add(i.source_node_id); grew = true; }
                }
                drop.forEach((d) => next.delete(d));
            } else {
                // Ticking a paper ticks its subject when that is missing too.
                let cur: number | null = id;
                while (cur != null && byId.has(cur)) { next.add(cur); cur = byId.get(cur)!.parent_source_node_id; }
            }
            return next;
        });

    const row = (i: (typeof items)[number], indent: boolean) => (
        <label key={i.source_node_id} className={`flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1 text-sm hover:bg-zinc-50 dark:hover:bg-zinc-800/50 ${indent ? "ml-6" : ""}`}>
            <input type="checkbox" checked={ticked.has(i.source_node_id)} onChange={() => toggle(i.source_node_id)} className="accent-indigo-600" />
            <span className={indent ? "text-zinc-700 dark:text-zinc-200" : "font-semibold text-zinc-800 dark:text-zinc-100"}>{i.label}</span>
            {i.codes.length > 0 && <span className="text-xs text-zinc-400">· {i.codes.join(" · ")}</span>}
            {i.removed_here && <span className={`${chip} bg-zinc-100 text-zinc-500 dark:bg-zinc-800`}>removed earlier</span>}
        </label>
    );

    const n = ticked.size;
    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true">
            <div className="flex max-h-[85vh] w-full max-w-lg flex-col gap-4 rounded-2xl bg-white p-5 shadow-xl dark:bg-zinc-900">
                <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-50">Add to {here} from {from}</h2>
                <div className="-mx-1 min-h-0 flex-1 space-y-2 overflow-y-auto px-1">
                    {groups.map((g) => (
                        <div key={g.key}>
                            {g.head ? row(g.head, false) : <div className="px-2 py-1 text-sm font-semibold text-zinc-500 dark:text-zinc-400">{g.title}</div>}
                            {g.rows.map((i) => row(i, true))}
                        </div>
                    ))}
                </div>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    Only adds; nothing is deleted. Exam runs aren&apos;t changed: tick new papers and give them max marks in runs that already exist.
                </p>
                <div className="flex flex-wrap justify-end gap-2">
                    <button onClick={onClose} disabled={busy} className={btnGhost}>Cancel</button>
                    <button
                        onClick={async () => {
                            setBusy(true);
                            await onAdd([...ticked]);
                            setBusy(false);
                        }}
                        disabled={busy || n === 0}
                        className={btnPrimary}
                    >
                        {busy && <Loader2 className="h-4 w-4 animate-spin" />} Add {n}
                    </button>
                </div>
            </div>
        </div>
    );
}
