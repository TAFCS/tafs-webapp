"use client";

import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
    AlertTriangle,
    ArrowDown,
    ArrowLeft,
    ArrowUp,
    ChevronDown,
    ChevronRight,
    Loader2,
    Plus,
    RotateCcw,
    Search,
    Trash2,
    Undo2,
} from "lucide-react";
import toast from "react-hot-toast";
import { useSubjectsAccess } from "@/hooks/use-subjects-access";
import {
    FIELD_LABEL,
    GRADING_LABEL,
    SUBJECT_TYPE_LABEL,
    subjectErrMsg,
    subjectTreesService,
    type CatalogueSubject,
    type Choice,
    type ElectivesView,
    type GradingKind,
    type NestedNode,
    type NodeCode,
    type NodeSettings,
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
const dayBefore = (d: string) => new Date(new Date(`${d}T00:00:00Z`).getTime() - 86_400_000).toISOString().slice(0, 10);

/**
 * TAFSD-736: one subject tree (a segment's template or a class's tree for a
 * year). A class tree inherits its template node by node: anything the class
 * changes is marked, and can be reset to the template.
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
    const [adding, setAdding] = useState<{ parentId: number | null } | null>(null);
    const [catalogue, setCatalogue] = useState<CatalogueSubject[]>([]);

    const load = useCallback(async () => {
        setLoading(true);
        try {
            setDetail(await subjectTreesService.get(id));
        } catch (err) {
            toast.error(subjectErrMsg(err, "Couldn't load the tree"));
        } finally {
            setLoading(false);
        }
    }, [id]);

    useEffect(() => {
        void load();
        subjectTreesService.catalogue().then(setCatalogue).catch(() => undefined);
    }, [load]);

    /** Runs a change that returns the refreshed tree. */
    const run = async (p: Promise<TreeDetail>, ok?: string) => {
        try {
            setDetail(await p);
            if (ok) toast.success(ok);
            return true;
        } catch (err) {
            toast.error(subjectErrMsg(err, "Couldn't save"));
            return false;
        }
    };

    if (loading && !detail) {
        return <div className="flex items-center gap-2 p-6 text-sm text-zinc-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</div>;
    }
    if (!detail) return <div className="p-6 text-sm text-zinc-500">Tree not found.</div>;

    const t = detail.tree;
    const isClass = t.kind === "CLASS";
    const title = isClass ? t.class?.description : `${t.segment?.name} template`;
    const node = detail.nodes.find((n) => n.id === selected) ?? null;

    const removeTree = async () => {
        if (!confirm(`Delete the whole ${t.academic_year} tree of ${title}? This cannot be undone.`)) return;
        try {
            await subjectTreesService.deleteTree(t.id);
            toast.success("Deleted");
            router.push("/subjects");
        } catch (err) {
            toast.error(subjectErrMsg(err, "Couldn't delete it"));
        }
    };

    /** Moves a node one place up or down among its siblings. */
    const move = async (n: TreeNode, dir: -1 | 1) => {
        const sibs = detail.nodes
            .filter((x) => x.parent_id === n.parent_id)
            .sort((a, b) => a.sort_order - b.sort_order || a.id - b.id);
        const i = sibs.findIndex((x) => x.id === n.id);
        const j = i + dir;
        if (j < 0 || j >= sibs.length) return;
        [sibs[i], sibs[j]] = [sibs[j], sibs[i]];
        for (let k = 0; k < sibs.length; k++) {
            const want = (k + 1) * 10;
            if (sibs[k].sort_order !== want) {
                const ok = await run(subjectTreesService.updateNode(sibs[k].id, { sort_order: want }));
                if (!ok) return;
            }
        }
    };

    return (
        <div className="space-y-5 p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                    <Link href="/subjects" className="inline-flex items-center gap-1 text-sm font-semibold text-zinc-500 hover:text-zinc-800">
                        <ArrowLeft className="h-4 w-4" /> Subjects
                    </Link>
                    <h1 className="mt-1 text-2xl font-black tracking-tight text-zinc-900 dark:text-zinc-50">
                        {title} <span className="text-zinc-400">· {t.academic_year}</span>
                    </h1>
                    <p className="mt-1 max-w-3xl text-sm text-zinc-500">
                        {isClass
                            ? t.template_id
                                ? "Built from the segment template. Template changes reach every setting this class has not changed; changed settings are marked and can be reset."
                                : "Not linked to a template: everything here belongs to this class."
                            : `Every class tree built from this template (${detail.class_trees.length}) follows it, except where a class has changed a setting.`}
                    </p>
                    {isClass && t.template_id && (
                        <Link href={`/subjects/trees/${t.template_id}`} className="mt-1 inline-block text-sm font-semibold text-indigo-600 hover:underline">Open the template</Link>
                    )}
                </div>
                <div className="flex items-center gap-2">
                    {isClass && (
                        <div className="flex rounded-xl border border-zinc-200 p-1 dark:border-zinc-700">
                            {(["tree", "electives"] as const).map((k) => (
                                <button
                                    key={k}
                                    onClick={() => setTab(k)}
                                    className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${tab === k ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900" : "text-zinc-600 dark:text-zinc-300"}`}
                                >
                                    {k === "tree" ? "Subjects" : "Student electives"}
                                </button>
                            ))}
                        </div>
                    )}
                    {canEdit && (
                        <button onClick={() => void removeTree()} className={`${btnGhost} text-red-600`}>
                            <Trash2 className="h-4 w-4" /> Delete tree
                        </button>
                    )}
                </div>
            </div>

            {tab === "electives" && isClass ? (
                <ElectivesTab detail={detail} canEdit={access.can("electives.manage")} />
            ) : (
                <>
                    {detail.warnings.length > 0 && (
                        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
                            {detail.warnings.map((w, i) => (
                                <div key={i} className="flex items-center gap-2">
                                    <AlertTriangle className="h-4 w-4 shrink-0" />
                                    <button className="text-left hover:underline" onClick={() => w.node_id && setSelected(w.node_id)}>{w.message}</button>
                                </div>
                            ))}
                        </div>
                    )}
                    <div className="grid gap-5 lg:grid-cols-5">
                        <div className={`${card} lg:col-span-3`}>
                            <div className="mb-3 flex items-center justify-between">
                                <div className="text-sm font-bold text-zinc-800 dark:text-zinc-100">
                                    {detail.nodes.filter((n) => !n.is_removed).length} subjects and parts
                                </div>
                                {canEdit && (
                                    <button onClick={() => setAdding({ parentId: null })} className={btnPrimary}>
                                        <Plus className="h-4 w-4" /> Add subject
                                    </button>
                                )}
                            </div>
                            {adding && (
                                <AddNode
                                    detail={detail}
                                    catalogue={catalogue}
                                    parentId={adding.parentId}
                                    onCancel={() => setAdding(null)}
                                    onAdd={async (body) => {
                                        if (await run(subjectTreesService.addNode(t.id, body), "Added")) setAdding(null);
                                    }}
                                />
                            )}
                            {detail.nested.length === 0 ? (
                                <div className="py-8 text-center text-sm text-zinc-400">No subjects yet.</div>
                            ) : (
                                <ul>
                                    {detail.nested.map((n) => (
                                        <NodeRow
                                            key={n.id}
                                            n={n}
                                            depth={0}
                                            groups={detail.option_groups}
                                            selected={selected}
                                            onSelect={setSelected}
                                            collapsed={collapsed}
                                            toggle={(nid) => setCollapsed((s) => { const x = new Set(s); if (x.has(nid)) x.delete(nid); else x.add(nid); return x; })}
                                            canEdit={canEdit}
                                            onAddChild={(pid) => setAdding({ parentId: pid })}
                                            onMove={move}
                                            onRemove={async (x) => {
                                                const what = x.template_node_id != null ? "Remove it from this class? (It stays in the template; you can restore it.)" : isClass ? "Delete it and everything under it?" : `Delete it and everything under it, from this template and from every class built from it?`;
                                                if (!confirm(`${x.label}: ${what}`)) return;
                                                if (await run(subjectTreesService.removeNode(x.id), "Removed") && selected === x.id) setSelected(null);
                                            }}
                                            onRestore={(x) => void run(subjectTreesService.restoreNode(x.id), "Restored")}
                                        />
                                    ))}
                                </ul>
                            )}
                        </div>
                        <div className="space-y-5 lg:col-span-2">
                            {node ? (
                                <NodePanel
                                    key={`${node.id}-${detail.tree.updated_at}-${node.overridden_fields.join()}`}
                                    node={node}
                                    detail={detail}
                                    canEdit={canEdit}
                                    onClose={() => setSelected(null)}
                                    onSave={(body) => run(subjectTreesService.updateNode(node.id, body), "Saved")}
                                    onReset={(field) => void run(subjectTreesService.resetField(node.id, field), "Back to the template")}
                                />
                            ) : (
                                <p className="rounded-2xl border border-dashed border-zinc-200 p-4 text-sm text-zinc-500 dark:border-zinc-700">
                                    Pick a subject to see and change its settings.
                                </p>
                            )}
                            <TreeSettings detail={detail} canEdit={canEdit} run={run} />
                        </div>
                    </div>
                </>
            )}
        </div>
    );
}

function NodeRow({
    n,
    depth,
    groups,
    selected,
    onSelect,
    collapsed,
    toggle,
    canEdit,
    onAddChild,
    onMove,
    onRemove,
    onRestore,
}: {
    n: NestedNode;
    depth: number;
    groups: TreeDetail["option_groups"];
    selected: number | null;
    onSelect: (id: number) => void;
    collapsed: Set<number>;
    toggle: (id: number) => void;
    canEdit: boolean;
    onAddChild: (parentId: number) => void;
    onMove: (n: TreeNode, dir: -1 | 1) => void;
    onRemove: (n: TreeNode) => void;
    onRestore: (n: TreeNode) => void;
}) {
    const open = !collapsed.has(n.id);
    const group = groups.find((g) => g.id === n.option_group_id);
    return (
        <li>
            <div
                className={`group flex items-center gap-2 rounded-xl py-1.5 pr-2 ${selected === n.id ? "bg-indigo-50 dark:bg-indigo-950/40" : "hover:bg-zinc-50 dark:hover:bg-zinc-800/50"} ${n.is_removed ? "opacity-50" : ""}`}
                style={{ paddingLeft: 8 + depth * 22 }}
            >
                <button onClick={() => toggle(n.id)} className={`h-5 w-5 shrink-0 text-zinc-400 ${n.children.length ? "" : "invisible"}`}>
                    {open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                </button>
                <button onClick={() => onSelect(n.id)} className="min-w-0 flex-1 text-left">
                    <span className={`text-sm font-semibold ${n.is_removed ? "line-through" : ""} text-zinc-800 dark:text-zinc-100`}>{n.label}</span>
                    {n.label !== n.name && <span className="ml-1.5 text-xs text-zinc-400">{n.name}</span>}
                    <span className="ml-2 inline-flex flex-wrap gap-1 align-middle">
                        {n.codes.map((c) => <span key={c.board} className={`${chip} bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300`}>{c.code}</span>)}
                        {n.paper_code && <span className={`${chip} bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300`}>{n.paper_code}</span>}
                        {n.subject_id == null && <span className={`${chip} bg-sky-50 text-sky-700 dark:bg-sky-950 dark:text-sky-300`}>paper</span>}
                        {n.weight != null && <span className={`${chip} bg-violet-50 text-violet-700 dark:bg-violet-950 dark:text-violet-300`}>{n.weight}%</span>}
                        {!n.is_compulsory && <span className={`${chip} bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300`}>elective{group ? ` · ${group.name}` : ""}</span>}
                        {n.children.length > 0 && n.children_on_sor === "ROLLED_UP" && <span className={`${chip} bg-zinc-100 text-zinc-500 dark:bg-zinc-800`}>one SOR line</span>}
                        {!n.counts_toward_parent && n.parent_id != null && <span className={`${chip} bg-zinc-100 text-zinc-500 dark:bg-zinc-800`}>not in parent</span>}
                        {!n.counts_toward_total && <span className={`${chip} bg-zinc-100 text-zinc-500 dark:bg-zinc-800`}>not in total</span>}
                        {n.grading_kind !== "MARKS" && <span className={`${chip} bg-zinc-100 text-zinc-500 dark:bg-zinc-800`}>{GRADING_LABEL[n.grading_kind].toLowerCase()}</span>}
                        {n.excluded_campus_ids.length > 0 && <span className={`${chip} bg-orange-50 text-orange-700 dark:bg-orange-950 dark:text-orange-300`}>off at {n.excluded_campus_ids.length} campus</span>}
                        {n.overridden_fields.length > 0 && <span className={`${chip} bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300`}>changed here</span>}
                        {n.is_removed && <span className={`${chip} bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300`}>removed</span>}
                        {(n.open_choices ?? 0) > 0 && <span className={`${chip} bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300`}>{n.open_choices} student{n.open_choices === 1 ? "" : "s"}</span>}
                    </span>
                </button>
                {canEdit && (
                    <span className="flex shrink-0 items-center gap-0.5 opacity-0 group-hover:opacity-100">
                        {n.is_removed ? (
                            <button title="Restore" onClick={() => onRestore(n)} className="rounded-lg p-1 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"><Undo2 className="h-4 w-4" /></button>
                        ) : (
                            <>
                                <button title="Move up" onClick={() => onMove(n, -1)} className="rounded-lg p-1 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"><ArrowUp className="h-4 w-4" /></button>
                                <button title="Move down" onClick={() => onMove(n, 1)} className="rounded-lg p-1 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"><ArrowDown className="h-4 w-4" /></button>
                                <button title="Add a part or paper under it" onClick={() => onAddChild(n.id)} className="rounded-lg p-1 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"><Plus className="h-4 w-4" /></button>
                                <button title="Remove" onClick={() => onRemove(n)} className="rounded-lg p-1 text-red-500 hover:bg-red-50 dark:hover:bg-red-950"><Trash2 className="h-4 w-4" /></button>
                            </>
                        )}
                    </span>
                )}
            </div>
            {open && n.children.length > 0 && (
                <ul>
                    {n.children.map((c) => (
                        <NodeRow key={c.id} n={c} depth={depth + 1} groups={groups} selected={selected} onSelect={onSelect} collapsed={collapsed} toggle={toggle} canEdit={canEdit} onAddChild={onAddChild} onMove={onMove} onRemove={onRemove} onRestore={onRestore} />
                    ))}
                </ul>
            )}
        </li>
    );
}

function AddNode({
    detail,
    catalogue,
    parentId,
    onCancel,
    onAdd,
}: {
    detail: TreeDetail;
    catalogue: CatalogueSubject[];
    parentId: number | null;
    onCancel: () => void;
    onAdd: (body: NodeSettings & { subject_id?: number | null }) => Promise<void>;
}) {
    const [mode, setMode] = useState<"subject" | "paper">(parentId == null ? "subject" : "paper");
    const [subjectId, setSubjectId] = useState<number | "">("");
    const [paper, setPaper] = useState("");
    const [elective, setElective] = useState(false);
    const [saving, setSaving] = useState(false);
    const parent = detail.nodes.find((n) => n.id === parentId);
    const active = catalogue.filter((c) => c.is_active);

    const submit = async () => {
        setSaving(true);
        const subject = active.find((c) => c.id === subjectId);
        const extra = subject && subject.subject_type !== "ACADEMIC" ? { grading_kind: "REMARKS" as GradingKind, counts_toward_total: false } : {};
        await onAdd({
            parent_id: parentId,
            ...(mode === "subject" ? { subject_id: Number(subjectId) } : { paper_name: paper.trim() }),
            is_compulsory: !elective,
            ...extra,
        });
        setSaving(false);
    };

    return (
        <div className="mb-3 space-y-3 rounded-2xl border border-indigo-200 bg-indigo-50/50 p-3 dark:border-indigo-900 dark:bg-indigo-950/30">
            <div className="text-sm font-semibold text-zinc-700 dark:text-zinc-200">
                {parent ? `Add under ${parent.label}` : "Add a top-level subject"}
            </div>
            <div className="flex gap-2 text-sm">
                <label className="flex items-center gap-1.5"><input type="radio" checked={mode === "subject"} onChange={() => setMode("subject")} /> A catalogue subject</label>
                <label className="flex items-center gap-1.5"><input type="radio" checked={mode === "paper"} onChange={() => setMode("paper")} /> A paper or part of this tree only</label>
            </div>
            {mode === "subject" ? (
                <select value={subjectId} onChange={(e) => setSubjectId(e.target.value ? Number(e.target.value) : "")} className={input}>
                    <option value="">Pick a subject…</option>
                    {active.map((c) => <option key={c.id} value={c.id}>{c.name} · {SUBJECT_TYPE_LABEL[c.subject_type]}</option>)}
                </select>
            ) : (
                <input value={paper} onChange={(e) => setPaper(e.target.value)} placeholder="e.g. Paper 1, Practical" className={input} />
            )}
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={elective} onChange={(e) => setElective(e.target.checked)} /> Elective (chosen per student)</label>
            <div className="flex gap-2">
                <button disabled={saving || (mode === "subject" ? subjectId === "" : !paper.trim())} onClick={() => void submit()} className={btnPrimary}>
                    {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} Add
                </button>
                <button onClick={onCancel} className={btnGhost}>Cancel</button>
            </div>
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
    parent_id: string;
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
    parent_id: n.parent_id == null ? "" : String(n.parent_id),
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
    if (f.parent_id !== a.parent_id) out.parent_id = f.parent_id ? Number(f.parent_id) : null;
    return out;
}

function NodePanel({
    node,
    detail,
    canEdit,
    onClose,
    onSave,
    onReset,
}: {
    node: TreeNode;
    detail: TreeDetail;
    canEdit: boolean;
    onClose: () => void;
    onSave: (body: NodeSettings) => Promise<boolean>;
    onReset: (field: string) => void;
}) {
    const [f, setF] = useState<Form>(() => toForm(node));
    const [saving, setSaving] = useState(false);
    const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => ({ ...x, [k]: v }));
    const changes = diff(node, f);
    const dirty = Object.keys(changes).length > 0;
    const inherited = node.template_node_id != null;
    const tpl = detail.template_nodes.find((x) => x.id === node.template_node_id);
    const hasChildren = detail.nodes.some((x) => x.parent_id === node.id);

    // Nodes it may move under: not itself or anything inside it.
    const inside = useMemo(() => {
        const out = new Set<number>([node.id]);
        let grew = true;
        while (grew) {
            grew = false;
            for (const x of detail.nodes) if (x.parent_id != null && out.has(x.parent_id) && !out.has(x.id)) { out.add(x.id); grew = true; }
        }
        return out;
    }, [detail.nodes, node.id]);

    const mark = (field: string) =>
        inherited && node.overridden_fields.includes(field) ? (
            <span className="ml-2 inline-flex items-center gap-1 text-[11px] font-semibold text-amber-600">
                changed here
                {canEdit && (
                    <button onClick={() => onReset(field)} title="Back to the template's value" className="inline-flex items-center gap-0.5 text-indigo-600 hover:underline">
                        <RotateCcw className="h-3 w-3" /> reset
                    </button>
                )}
            </span>
        ) : null;

    const label = (text: string, field: string) => (
        <div className="mb-1 flex items-center text-xs font-semibold text-zinc-500">
            {text}
            {mark(field)}
        </div>
    );

    const save = async () => {
        setSaving(true);
        await onSave(changes);
        setSaving(false);
    };

    return (
        <div className={`${card} space-y-4`}>
            <div className="flex items-start justify-between gap-2">
                <div>
                    <div className="text-base font-bold text-zinc-900 dark:text-zinc-50">{node.label}</div>
                    <div className="text-xs text-zinc-500">
                        {node.subject_id != null ? `Catalogue subject: ${node.name}${node.subject_type ? ` · ${SUBJECT_TYPE_LABEL[node.subject_type]}` : ""}` : "Paper or part of this tree only"}
                        {inherited ? " · from the template" : detail.tree.kind === "CLASS" && detail.tree.template_id ? " · added by this class" : ""}
                    </div>
                    {node.subject_active === false && <div className="text-xs font-semibold text-red-600">This subject is switched off in the catalogue.</div>}
                </div>
                <button onClick={onClose} className="text-sm text-zinc-400 hover:text-zinc-700">Close</button>
            </div>

            {inherited && node.overridden_fields.length > 0 && canEdit && (
                <button onClick={() => onReset("all")} className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:underline">
                    <RotateCcw className="h-3 w-3" /> Reset all {node.overridden_fields.length} changed setting{node.overridden_fields.length === 1 ? "" : "s"} to the template
                    ({node.overridden_fields.map((x) => FIELD_LABEL[x] ?? x).join(", ")})
                </button>
            )}

            <fieldset disabled={!canEdit} className="space-y-3">
                {node.subject_id == null && (
                    <div>{label("Name", "name")}<input value={f.paper_name} onChange={(e) => set("paper_name", e.target.value)} className={input} /></div>
                )}
                <div>
                    {label("Label on the Statement of Result", "sor_label")}
                    <input value={f.sor_label} onChange={(e) => set("sor_label", e.target.value)} placeholder={node.name} className={input} />
                    {tpl && node.overridden_fields.includes("sor_label") && <div className="mt-0.5 text-[11px] text-zinc-400">Template: {tpl.sor_label || tpl.name}</div>}
                </div>
                <div>
                    {label("Sits under", "parent")}
                    <select value={f.parent_id} onChange={(e) => set("parent_id", e.target.value)} className={input}>
                        <option value="">Top level</option>
                        {detail.nodes.filter((x) => !inside.has(x.id) && !x.is_removed).map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
                    </select>
                </div>
                {hasChildren && (
                    <div>
                        {label("Its parts on the SOR", "children_on_sor")}
                        <select value={f.children_on_sor} onChange={(e) => set("children_on_sor", e.target.value as Form["children_on_sor"])} className={input}>
                            <option value="LISTED">Listed under it, each on its own line</option>
                            <option value="ROLLED_UP">Rolled into its one line</option>
                        </select>
                    </div>
                )}
                {node.parent_id != null && (
                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            {label("Weight in its parent (%)", "weight")}
                            <input type="number" min={0} max={100} step="0.01" value={f.weight} onChange={(e) => set("weight", e.target.value)} placeholder="split evenly" className={input} />
                        </div>
                        <label className="mt-5 flex items-center gap-2 text-sm">
                            <input type="checkbox" checked={f.counts_toward_parent} onChange={(e) => set("counts_toward_parent", e.target.checked)} /> Counts toward its parent
                            {mark("counts_toward_parent")}
                        </label>
                    </div>
                )}
                <div className="grid grid-cols-2 gap-3">
                    <div>
                        {label("Grading", "grading_kind")}
                        <select value={f.grading_kind} onChange={(e) => set("grading_kind", e.target.value as GradingKind)} className={input}>
                            {Object.entries(GRADING_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                        </select>
                    </div>
                    <label className="mt-5 flex items-center gap-2 text-sm">
                        <input type="checkbox" checked={f.counts_toward_total} onChange={(e) => set("counts_toward_total", e.target.checked)} /> Counts toward total, % and position
                        {mark("counts_toward_total")}
                    </label>
                </div>
                <div className="grid grid-cols-2 gap-3">
                    <div>
                        {label("Who takes it", "is_compulsory")}
                        <select value={f.is_compulsory ? "1" : "0"} onChange={(e) => set("is_compulsory", e.target.value === "1")} className={input}>
                            <option value="1">Compulsory: the whole class</option>
                            <option value="0">Elective: chosen per student</option>
                        </select>
                    </div>
                    {!f.is_compulsory && (
                        <div>
                            {label("Option group", "option_group")}
                            <select value={f.option_group_id} onChange={(e) => set("option_group_id", e.target.value)} className={input}>
                                <option value="">None</option>
                                {detail.option_groups.map((g) => <option key={g.id} value={g.id}>{g.name} (pick {g.pick_count})</option>)}
                            </select>
                        </div>
                    )}
                </div>
                <div className="grid grid-cols-2 gap-3">
                    <div>{label("Short code (timetable)", "short_code")}<input value={f.short_code} onChange={(e) => set("short_code", e.target.value)} placeholder="MA" className={input} /></div>
                    <div>{label("Paper code", "paper_code")}<input value={f.paper_code} onChange={(e) => set("paper_code", e.target.value)} placeholder="2059/01" className={input} /></div>
                </div>
                <div>
                    {label("Exam-board codes", "codes")}
                    <div className="space-y-2">
                        {f.codes.map((c, i) => (
                            <div key={i} className="flex gap-2">
                                <input value={c.board} onChange={(e) => set("codes", f.codes.map((x, j) => (j === i ? { ...x, board: e.target.value } : x)))} placeholder="Board (Cambridge)" className={input} />
                                <input value={c.code} onChange={(e) => set("codes", f.codes.map((x, j) => (j === i ? { ...x, code: e.target.value } : x)))} placeholder="Code (1123)" className={input} />
                                <button onClick={() => set("codes", f.codes.filter((_, j) => j !== i))} className="rounded-lg px-2 text-red-500 hover:bg-red-50"><Trash2 className="h-4 w-4" /></button>
                            </div>
                        ))}
                        <button onClick={() => set("codes", [...f.codes, { board: f.codes.length ? "" : "Cambridge", code: "" }])} className="text-xs font-semibold text-indigo-600 hover:underline">+ Add a board code</button>
                    </div>
                </div>
                <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={f.is_taught} onChange={(e) => set("is_taught", e.target.checked)} /> Taught: can have teachers, periods and attendance
                    {mark("is_taught")}
                </label>
                <div>
                    {label("Not offered at", "campuses")}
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
                    <div className="mt-1 text-[11px] text-zinc-400">Switching it off at a campus switches off everything under it there too.</div>
                </div>
            </fieldset>
            {canEdit && (
                <div className="flex gap-2">
                    <button disabled={!dirty || saving} onClick={() => void save()} className={btnPrimary}>
                        {saving && <Loader2 className="h-4 w-4 animate-spin" />} Save
                    </button>
                    {dirty && <button onClick={() => setF(toForm(node))} className={btnGhost}>Discard</button>}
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
                            <span>{g.name} · pick {g.pick_count}{g.template_group_id ? <span className="text-xs text-zinc-400"> · from the template</span> : null}</span>
                            {canEdit && !g.template_group_id && (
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
        choices.find((c) => c.node_id === nodeId && c.starts_on <= on && (c.ends_on == null || c.ends_on >= on));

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
                await subjectTreesService.endChoice(choice.id, dayBefore(on));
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
                    <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, G.R. or CC" className={`${input} w-60 pl-9`} />
                </div>
            </div>
            <p className="text-xs text-zinc-500">
                Ticking a box starts the elective on the date above; unticking ends it the day before, so earlier attendance and results stay with it.
                Compulsory subjects need nothing here.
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
                                                <div className="text-xs text-zinc-400">CC {s.cc}{s.gr_number ? ` · ${s.gr_number}` : ""}{s.section ? ` · ${s.section}` : ""} · {s.choices.length} choice(s)</div>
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
