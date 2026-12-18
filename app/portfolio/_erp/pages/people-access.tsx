"use client";

// Mirror of app/(dashboard)/system/users/page.tsx: the people list, and a
// drawer with Identity, Job, Access (packs, tiles, sub-permissions) and Scope.
// A tile or sub-permission is allowed by the role, a pack, or an explicit
// grant; an explicit deny wins.
import { useMemo, useState, type Dispatch, type SetStateAction } from "react";
import { Check, ChevronDown, ChevronRight, Eye, Smartphone, UserCheck, UserMinus, UserPlus, X } from "lucide-react";
import { Button, cx, fieldCls, inputCls } from "../../_components/ui";
import {
    CAMPUSES,
    CATALOG,
    CLASSES,
    DEPARTMENTS,
    PACKS,
    PEOPLE,
    ROLE_TILES,
    SECTIONS,
    SEGMENTS,
    STAFF_ROLES,
    campusById,
    departmentById,
    employeeById,
    fmtMoney,
    type CatalogTile,
    type Person,
    type ScopeDimension,
    type StaffRole,
    type TileAction,
} from "../fixtures";
import {
    AllFiltersButton,
    CheckList,
    MultiSelect,
    Checkbox,
    Drawer,
    FieldLabel,
    FilterChips,
    FilterDropdown,
    FilterGroup,
    FilterLayout,
    FiltersPanel,
    PageHeader,
    Panel,
    SearchPill,
    Select,
    StatCard,
    Tabs,
    ToggleTiles,
    toggleIn,
    useFiltersPanel,
    useToast,
    type FilterChip,
    type FilterOption,
} from "../ui";

type Tab = "identity" | "job" | "access" | "scope";

const SCOPE_DIMENSIONS: Array<{ key: ScopeDimension; label: string; hint: string; staffEffect: string; options: Array<{ id: string; label: string }> }> = [
    { key: "campuses", label: "Campuses", hint: "Which campuses' records they may touch", staffEffect: "Staff and students at the selected campuses only.", options: CAMPUSES.map((c) => ({ id: String(c.id), label: c.name })) },
    { key: "segments", label: "Segments", hint: "Primary, middle, O level…", staffEffect: "Limits staff to those with a segment set (teachers and some academic admin). Support staff have none and will be hidden.", options: SEGMENTS.map((s) => ({ id: s, label: s })) },
    { key: "classes", label: "Classes", hint: "Narrowed by the chosen segments", staffEffect: "Students only; does not narrow staff.", options: CLASSES.map((c) => ({ id: String(c.id), label: c.description })) },
    { key: "sections", label: "Sections", hint: "Sections within those classes", staffEffect: "Students only; does not narrow staff.", options: SECTIONS.map((s) => ({ id: s, label: `Section ${s}` })) },
    { key: "departments", label: "Departments", hint: "Employee records only", staffEffect: "Staff in the selected departments only; staff with no department set will be hidden.", options: DEPARTMENTS.map((d) => ({ id: String(d.id), label: d.name })) },
];

const roleLabel = (r: string) => r.replace(/_/g, " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase());

function RoleTag({ role }: { role: string }) {
    return <span className="inline-flex h-5 items-center rounded border border-line px-1.5 text-[11px] font-medium text-ink-2">{roleLabel(role)}</span>;
}

function AllowDeny({ state, onAllow, onDeny, small }: { state: "allowed" | "denied"; onAllow: () => void; onDeny: () => void; small?: boolean }) {
    const sz = small ? "h-6 w-6" : "h-7 w-7";
    return (
        <div className="flex shrink-0 gap-1">
            <button type="button" title="Allow" aria-pressed={state === "allowed"} onClick={onAllow} className={cx(sz, "flex items-center justify-center rounded-lg border transition-colors duration-100", state === "allowed" ? "border-ok bg-ok-tint text-ok" : "border-line text-ink-3 hover:text-ink")}>
                <Check className="h-3.5 w-3.5" />
            </button>
            <button type="button" title="Deny" aria-pressed={state === "denied"} onClick={onDeny} className={cx(sz, "flex items-center justify-center rounded-lg border transition-colors duration-100", state === "denied" ? "border-bad bg-bad-tint text-bad" : "border-line text-ink-3 hover:text-ink")}>
                <X className="h-3.5 w-3.5" />
            </button>
        </div>
    );
}

type PersonState = "active" | "inactive";
type PayrollState = "on" | "off";
type PeopleDim = "role" | "state" | "campus" | "department" | "payroll";

export function PeopleAccessPage() {
    const toast = useToast();
    const [people, setPeople] = useState<Person[]>(PEOPLE);
    const [panelOpen, setPanelOpen] = useFiltersPanel("people");
    const [q, setQ] = useState("");
    const [roles, setRoles] = useState<StaffRole[]>([]);
    const [states, setStates] = useState<PersonState[]>([]);
    const [campusIds, setCampusIds] = useState<number[]>([]);
    const [departmentIds, setDepartmentIds] = useState<number[]>([]);
    const [payroll, setPayroll] = useState<PayrollState[]>([]);
    const [openId, setOpenId] = useState<number | null>(null);

    // Every filter but `skip`, so each option's count says what picking it would show.
    const passes = (p: Person, skip?: PeopleDim) => {
        const e = employeeById(p.employee_id);
        if (q.trim() && !`${p.full_name} ${p.username}`.toLowerCase().includes(q.trim().toLowerCase())) return false;
        if (skip !== "role" && roles.length && !roles.includes(p.role)) return false;
        if (skip !== "state" && states.length && !states.includes(p.is_active ? "active" : "inactive")) return false;
        if (skip !== "campus" && campusIds.length && !(e && campusIds.includes(e.campus_id))) return false;
        if (skip !== "department" && departmentIds.length && !(e && e.department_id != null && departmentIds.includes(e.department_id))) return false;
        if (skip !== "payroll" && payroll.length && !payroll.includes(p.payroll ? "on" : "off")) return false;
        return true;
    };
    const countBy = (skip: PeopleDim, hit: (p: Person) => boolean) => people.filter((p) => passes(p, skip) && hit(p)).length;
    const filtered = people.filter((p) => passes(p));
    const open = people.find((p) => p.id === openId) ?? null;

    const roleOpts = STAFF_ROLES.map((r) => ({ id: r, label: roleLabel(r), count: countBy("role", (p) => p.role === r) })).filter((o) => people.some((p) => p.role === o.id));
    const stateOpts: Array<FilterOption<PersonState>> = [
        { id: "active", label: "Active", count: countBy("state", (p) => p.is_active) },
        { id: "inactive", label: "Inactive", count: countBy("state", (p) => !p.is_active) },
    ];
    const campusOpts = CAMPUSES.slice(0, 2).map((c) => ({ id: c.id, label: c.name, count: countBy("campus", (p) => employeeById(p.employee_id)?.campus_id === c.id) }));
    const departmentOpts = DEPARTMENTS.map((d) => ({ id: d.id, label: d.name }));
    const payrollOpts: Array<FilterOption<PayrollState>> = [
        { id: "on", label: "On payroll" },
        { id: "off", label: "Not on payroll" },
    ];

    const setCount = [roles.length, states.length, campusIds.length, departmentIds.length, payroll.length].filter(Boolean).length;
    const toggler =
        <A,>(set: Dispatch<SetStateAction<A[]>>) =>
        (id: A) =>
            set((l) => toggleIn(l, id));
    const clearAll = () => {
        setQ("");
        setRoles([]);
        setStates([]);
        setCampusIds([]);
        setDepartmentIds([]);
        setPayroll([]);
    };
    const chips: FilterChip[] = [
        ...roles.map((r) => ({ key: `r-${r}`, label: roleLabel(r), onRemove: () => toggler(setRoles)(r) })),
        ...states.map((s) => ({ key: `s-${s}`, label: s === "active" ? "Active" : "Inactive", onRemove: () => toggler(setStates)(s) })),
        ...campusIds.map((id) => ({ key: `c-${id}`, label: campusById(id)?.name ?? "", onRemove: () => toggler(setCampusIds)(id) })),
        ...departmentIds.map((id) => ({ key: `d-${id}`, label: departmentById(id)?.name ?? "", onRemove: () => toggler(setDepartmentIds)(id) })),
        ...payroll.map((v) => ({ key: `p-${v}`, label: v === "on" ? "On payroll" : "Not on payroll", onRemove: () => toggler(setPayroll)(v) })),
    ];
    const onlyActive = states.length === 1 && states[0] === "active";
    const activeCount = people.filter((p) => p.is_active).length;

    const panel = (
        <FiltersPanel id="people-filters" setCount={setCount} onClear={clearAll} onClose={() => setPanelOpen(false)}>
            <FilterGroup label="Role" empty="Any role" set={roles.length > 0}>
                <CheckList options={roleOpts} value={roles} onToggle={toggler(setRoles)} />
            </FilterGroup>
            <FilterGroup label="Status" empty="Active and inactive" set={states.length > 0}>
                <ToggleTiles options={stateOpts} value={states} onToggle={toggler(setStates)} unit="people" />
            </FilterGroup>
            <FilterGroup label="Campus" empty="Any campus" set={campusIds.length > 0}>
                <ToggleTiles options={campusOpts} value={campusIds} onToggle={toggler(setCampusIds)} unit="people" />
            </FilterGroup>
            <FilterGroup label="Department">
                <MultiSelect label="Department" placeholder="Any department" options={departmentOpts} value={departmentIds} onToggle={toggler(setDepartmentIds)} onClear={() => setDepartmentIds([])} />
            </FilterGroup>
            <FilterGroup label="Payroll" empty="Either" set={payroll.length > 0}>
                <CheckList options={payrollOpts} value={payroll} onToggle={toggler(setPayroll)} />
            </FilterGroup>
        </FiltersPanel>
    );

    return (
        <div className="space-y-6">
            <PageHeader
                title="People & Access"
                subtitle="Create a person, set their job, and grant TAFSync tiles in one place."
                actions={
                    <Button variant="cta" disabled title="Creating people writes accounts; this demo edits the existing ones">
                        <UserPlus className="h-4 w-4" aria-hidden /> New person
                    </Button>
                }
                side={
                    <>
                        <StatCard tone="blue" label="People" value={people.length} sub="With a TAFSync sign-in" />
                        <StatCard tone="peach" label="Active" value={activeCount} sub={onlyActive ? "Showing only these" : `${people.length - activeCount} can't sign in. Show active`} active={onlyActive} onClick={() => setStates(onlyActive ? [] : ["active"])} />
                        <StatCard label="On payroll" value={people.filter((p) => p.payroll).length} sub="Linked to an employee record" />
                    </>
                }
            />

            <FilterLayout open={panelOpen} onClose={() => setPanelOpen(false)} panel={panel}>
                <div className="space-y-3">
                    <div className="flex flex-wrap items-center gap-2">
                        <SearchPill label="Search people" value={q} onChange={setQ} placeholder="Search by name or username…" />
                        <FilterDropdown label="Role" value={roles} options={roleOpts} placeholder="Any role" onToggle={toggler(setRoles)} onClear={() => setRoles([])} />
                        <FilterDropdown label="Status" value={states} options={stateOpts} placeholder="Active and inactive" onToggle={toggler(setStates)} onClear={() => setStates([])} />
                        <FilterDropdown label="Campus" value={campusIds} options={campusOpts} placeholder="Any campus" onToggle={toggler(setCampusIds)} onClear={() => setCampusIds([])} />
                        <AllFiltersButton open={panelOpen} count={setCount} onClick={() => setPanelOpen(!panelOpen)} controls="people-filters" />
                    </div>
                    <FilterChips chips={chips} onClearAll={clearAll} trailing={`${filtered.length} of ${people.length} people`} />
                </div>
                <Panel className="overflow-hidden">
                    {filtered.length === 0 ? (
                        <div className="px-4 py-10 text-center">
                            <p className="text-[13px] text-ink-2">No people match {setCount > 0 ? "these filters" : "that search"}.</p>
                            <Button className="mt-3" onClick={clearAll}>
                                <X className="h-4 w-4" aria-hidden /> Clear {setCount > 0 ? "filters" : "search"}
                            </Button>
                        </div>
                    ) : (
                        <ul>
                            {filtered.map((p) => {
                                const e = employeeById(p.employee_id);
                                return (
                                    <li key={p.id} className="flex items-center gap-2 border-b border-line px-2 last:border-0 hover:bg-sunken">
                                        <button type="button" onClick={() => setOpenId(p.id)} className="flex min-w-0 flex-1 items-center gap-3 px-2 py-2.5 text-left">
                                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-tint text-[11px] font-semibold text-brand">
                                                {p.full_name.split(/[\s.]/).map((w) => w[0]).join("").slice(0, 2).toUpperCase()}
                                            </span>
                                            <span className="min-w-0">
                                                <span className="flex flex-wrap items-center gap-2">
                                                    <span className="text-[14px] font-medium text-ink">{p.full_name}</span>
                                                    <RoleTag role={p.role} />
                                                    <span className="inline-flex items-center gap-1.5 text-[12px] text-ink-2">
                                                        <span className={cx("h-1.5 w-1.5 rounded-full", p.is_active ? "bg-ok" : "bg-line-strong")} aria-hidden />
                                                        {p.is_active ? "Active" : "Inactive"}
                                                    </span>
                                                </span>
                                                <span className="block truncate text-[12px] text-ink-3">
                                                    <span className="tabular-nums">{p.username}</span>
                                                    {e && ` · ${departmentById(e.department_id)?.name} · ${campusById(e.campus_id)?.name}`}
                                                    {!p.payroll && " · not on payroll"}
                                                </span>
                                            </span>
                                        </button>
                                        <button type="button" title="Reveal password: not available in the demo, accounts here have none" disabled className="rounded-lg p-1.5 text-ink-3 opacity-40">
                                            <Eye className="h-4 w-4" />
                                        </button>
                                        <button
                                            type="button"
                                            title={p.is_active ? "Deactivate" : "Activate"}
                                            onClick={() => {
                                                setPeople((l) => l.map((x) => (x.id === p.id ? { ...x, is_active: !x.is_active } : x)));
                                                toast(`${p.username} ${p.is_active ? "deactivated: they can no longer sign in" : "activated"}.`);
                                            }}
                                            className="rounded-lg p-1.5 text-ink-3 hover:bg-canvas hover:text-ink"
                                        >
                                            {p.is_active ? <UserMinus className="h-4 w-4" /> : <UserCheck className="h-4 w-4" />}
                                        </button>
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                </Panel>
            </FilterLayout>
            {open && (
                <PersonDrawer
                    key={open.id}
                    person={open}
                    onClose={() => setOpenId(null)}
                    onSave={(next, summary) => {
                        setPeople((l) => l.map((x) => (x.id === next.id ? next : x)));
                        setOpenId(null);
                        toast(summary);
                    }}
                />
            )}
        </div>
    );
}

function PersonDrawer({ person, onClose, onSave }: { person: Person; onClose: () => void; onSave: (p: Person, summary: string) => void }) {
    const [tab, setTab] = useState<Tab>("access");
    const [draft, setDraft] = useState<Person>(person);
    const [expandedTiles, setExpandedTiles] = useState<Record<string, boolean>>({ "finance.vouchers": true });
    const e = employeeById(person.employee_id);
    const set = (p: Partial<Person>) => setDraft((d) => ({ ...d, ...p }));

    const packTiles = useMemo(() => new Set(PACKS.filter((p) => draft.packIds.includes(p.id)).flatMap((p) => p.tileIds)), [draft.packIds]);
    const packActions = useMemo(() => new Set(PACKS.filter((p) => draft.packIds.includes(p.id)).flatMap((p) => p.tileActions)), [draft.packIds]);
    const roleTiles = ROLE_TILES[draft.role];

    const tileSources = (id: string) => [
        ...(roleTiles.includes(id) ? [`role ${roleLabel(draft.role)}`] : []),
        ...PACKS.filter((p) => draft.packIds.includes(p.id) && p.tileIds.includes(id)).map((p) => p.name),
    ];
    const tileState = (t: CatalogTile): "allowed" | "denied" => {
        if (t.id in draft.grants) return draft.grants[t.id] ? "allowed" : "denied";
        return roleTiles.includes(t.id) || packTiles.has(t.id) ? "allowed" : "denied";
    };
    const actionState = (t: CatalogTile, a: TileAction): "allowed" | "denied" => {
        const key = `${t.id}#${a.id}`;
        if (key in draft.actionGrants) return draft.actionGrants[key] ? "allowed" : "denied";
        if (a.default) return tileState(t);
        return draft.role === "SUPER_ADMIN" || packActions.has(key) ? "allowed" : "denied";
    };

    const changed = useMemo(() => {
        const n = (x: object) => JSON.stringify(x);
        const parts: string[] = [];
        if (n(draft.grants) !== n(person.grants)) parts.push("tiles");
        if (n(draft.actionGrants) !== n(person.actionGrants)) parts.push("sub-permissions");
        if (n(draft.packIds) !== n(person.packIds)) parts.push("packs");
        if (n(draft.scope) !== n(person.scope)) parts.push("scope");
        if (draft.role !== person.role || draft.full_name !== person.full_name || draft.username !== person.username || draft.is_active !== person.is_active) parts.push("identity");
        return parts;
    }, [draft, person]);

    const effective = CATALOG.flatMap((m) => m.tiles).filter((t) => tileState(t) === "allowed");
    const scopeSummary = SCOPE_DIMENSIONS.filter((d) => draft.scope[d.key].length > 0)
        .map((d) => `${d.label}: ${draft.scope[d.key].map((id) => d.options.find((o) => o.id === id)?.label).join(", ")}`)
        .join(" · ") || "Everything: no dimension is restricted.";

    return (
        <Drawer
            title={person.full_name}
            subtitle={person.username}
            width={600}
            onClose={onClose}
            tabs={<Tabs tabs={(["identity", "job", "access", "scope"] as Tab[]).map((t) => ({ id: t, label: t }))} value={tab} onChange={setTab} />}
            footer={
                <>
                    {changed.length > 0 && <span className="mr-auto self-center text-[12px] text-ink-3">Unsaved: {changed.join(", ")}</span>}
                    <Button onClick={onClose}>Cancel</Button>
                    <Button variant="cta" disabled={changed.length === 0} title={changed.length === 0 ? "Nothing changed yet" : undefined} onClick={() => onSave(draft, `Saved ${draft.username}: ${changed.join(", ")} updated. It applies at their next request.`)}>
                        Save
                    </Button>
                </>
            }
        >
            {tab === "identity" && (
                <div className="grid gap-3">
                    <div>
                        <FieldLabel htmlFor="pa-name">Full name</FieldLabel>
                        <input id="pa-name" className={inputCls} value={draft.full_name} onChange={(ev) => set({ full_name: ev.target.value })} />
                    </div>
                    <div>
                        <FieldLabel htmlFor="pa-user">Username</FieldLabel>
                        <input id="pa-user" className={cx(inputCls, "tabular-nums")} value={draft.username} onChange={(ev) => set({ username: ev.target.value })} />
                    </div>
                    <div>
                        <FieldLabel htmlFor="pa-pass">New password (optional)</FieldLabel>
                        <input id="pa-pass" type="password" className={inputCls} placeholder="Leave empty to keep the current one" />
                    </div>
                    <div>
                        <FieldLabel htmlFor="pa-role">Base role</FieldLabel>
                        <Select id="pa-role" value={draft.role} onChange={(v) => set({ role: v as StaffRole })}>
                            {STAFF_ROLES.map((r) => (
                                <option key={r} value={r}>
                                    {roleLabel(r)}
                                </option>
                            ))}
                        </Select>
                        <p className="mt-1 text-[12px] text-ink-3">You can never give a role that carries more than you hold yourself.</p>
                    </div>
                    <label className="flex items-center gap-2 text-[13px] text-ink">
                        <Checkbox checked={draft.is_active} onChange={(v) => set({ is_active: v })} label="Active" /> Active
                    </label>
                </div>
            )}

            {tab === "job" && (
                <div className="grid gap-3 sm:grid-cols-2">
                    {e ? (
                        <>
                            {[
                                ["Campus", campusById(e.campus_id)?.name],
                                ["Department", departmentById(e.department_id)?.name],
                                ["Staff category", e.department_id === 2 ? "Teaching" : "Non-teaching"],
                                ["Job title", e.job_title],
                                ["Join date", draft.join_date],
                                ["Monthly pay (PKR)", draft.monthly_pay ? fmtMoney(draft.monthly_pay) : "—"],
                            ].map(([k, v]) => (
                                <div key={k as string}>
                                    <FieldLabel>{k}</FieldLabel>
                                    <div className={cx(fieldCls, "flex h-8 w-full items-center border-transparent bg-fill px-3 text-ink", (k as string).includes("pay") && "tabular-nums")}>{v}</div>
                                </div>
                            ))}
                            <div className="sm:col-span-2">
                                <FieldLabel>Reporting manager</FieldLabel>
                                <p className="text-[13px] text-ink-2">Set by a super admin in Reporting Hierarchy.</p>
                            </div>
                        </>
                    ) : (
                        <p className="text-[13px] text-ink-3 sm:col-span-2">This account has no employee record, so there is no job to show.</p>
                    )}
                </div>
            )}

            {tab === "access" && (
                <div className="space-y-5">
                    <div className="flex flex-wrap items-center gap-2 text-[12px] text-ink-3">
                        <RoleTag role={draft.role} /> Role baseline stays; packs and tiles add on top. An explicit deny wins.
                    </div>
                    <div>
                        <p className="mb-2 text-[13px] font-semibold text-ink">Access packs</p>
                        <div className="flex flex-wrap gap-1.5">
                            {PACKS.map((p) => {
                                const on = draft.packIds.includes(p.id);
                                return (
                                    <button
                                        key={p.id}
                                        type="button"
                                        aria-pressed={on}
                                        title={p.description}
                                        onClick={() => set({ packIds: on ? draft.packIds.filter((x) => x !== p.id) : [...draft.packIds, p.id] })}
                                        className={cx("inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium transition-colors duration-100", on ? "border-transparent bg-brand text-white" : "border-transparent bg-fill text-ink-2 hover:bg-fill-2")}
                                    >
                                        {p.app && <Smartphone className="h-3.5 w-3.5" aria-hidden />}
                                        {p.name}
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                    {CATALOG.map((mod) => (
                        <div key={mod.id}>
                            <p className="mb-1.5 px-1 text-[12px] font-medium capitalize text-ink-3">{mod.id}</p>
                            <ul className="divide-y divide-line rounded-xl border border-line">
                                {mod.tiles.map((t) => {
                                    const st = tileState(t);
                                    const src = tileSources(t.id);
                                    const expanded = !!expandedTiles[t.id];
                                    const overrides = t.actions.filter((a) => `${t.id}#${a.id}` in draft.actionGrants).length;
                                    return (
                                        <li key={t.id}>
                                            <div className="flex items-center gap-2 px-2 py-2">
                                                {t.actions.length > 0 ? (
                                                    <button type="button" title={expanded ? "Hide sub-permissions" : "Show sub-permissions"} onClick={() => setExpandedTiles((x) => ({ ...x, [t.id]: !expanded }))} className="rounded-lg p-1 text-ink-3 hover:bg-fill hover:text-ink">
                                                        {expanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                                                    </button>
                                                ) : (
                                                    <span className="w-[22px]" />
                                                )}
                                                <div className="min-w-0 flex-1">
                                                    <p className="truncate text-[13px] font-medium text-ink">
                                                        {t.label}
                                                        {t.actions.length > 0 && <span className="ml-2 text-[11px] font-normal text-ink-3">{overrides > 0 ? `${overrides} override${overrides > 1 ? "s" : ""}` : `${t.actions.length} sub-permissions`}</span>}
                                                    </p>
                                                    {st === "allowed" && !(t.id in draft.grants) && src.length > 0 && <p className="truncate text-[11px] text-ink-3">via {src.join(", ")}</p>}
                                                    {t.id in draft.grants && <p className="text-[11px] text-brand">Explicit {draft.grants[t.id] ? "grant" : "deny"}</p>}
                                                </div>
                                                <AllowDeny state={st} onAllow={() => set({ grants: { ...draft.grants, [t.id]: true } })} onDeny={() => set({ grants: { ...draft.grants, [t.id]: false } })} />
                                            </div>
                                            {expanded && t.actions.length > 0 && (
                                                <ul className="mb-2 ml-8 mr-2 border-l border-line pl-3">
                                                    {st === "denied" && <li className="py-1 text-[11px] font-medium text-warn">The tile itself is not granted; these do nothing until it is.</li>}
                                                    {t.actions.map((a) => {
                                                        const key = `${t.id}#${a.id}`;
                                                        return (
                                                            <li key={key} className="flex items-center gap-2 py-1">
                                                                <div className="min-w-0 flex-1">
                                                                    <p className="truncate text-[12px] font-medium text-ink">
                                                                        {a.label}
                                                                        {a.default && <span className="ml-2 rounded-lg bg-fill px-1.5 py-px text-[11px] font-medium text-ink-3">Default</span>}
                                                                        {key in draft.actionGrants && <span className="ml-2 rounded-lg bg-brand-tint px-1.5 py-px text-[11px] font-medium text-brand">Override</span>}
                                                                    </p>
                                                                    {a.description && <p className="truncate text-[11px] text-ink-3">{a.description}</p>}
                                                                </div>
                                                                <AllowDeny small state={actionState(t, a)} onAllow={() => set({ actionGrants: { ...draft.actionGrants, [key]: true } })} onDeny={() => set({ actionGrants: { ...draft.actionGrants, [key]: false } })} />
                                                            </li>
                                                        );
                                                    })}
                                                </ul>
                                            )}
                                        </li>
                                    );
                                })}
                            </ul>
                        </div>
                    ))}
                    <div className="rounded-lg bg-brand-ink p-4 text-on-brand">
                        <p className="text-[12px] text-on-brand-2">What the session carries after save</p>
                        <pre className="mt-2 overflow-x-auto tabular-nums text-[11px] leading-5 text-white">
                            {`tiles: [${effective.map((t) => `"${t.id}"`).join(", ")}]\n`}
                            {`effectiveActions["finance.vouchers"]: [${(() => {
                                const t = CATALOG[0].tiles.find((x) => x.id === "finance.vouchers")!;
                                return t.actions.filter((a) => actionState(t, a) === "allowed").map((a) => `"${a.id}"`).join(", ");
                            })()}]`}
                        </pre>
                        <p className="mt-2 text-[11px] text-on-brand-2">The web app hides buttons from this; the API checks the same list on every request with @RequireAction.</p>
                    </div>
                </div>
            )}

            {tab === "scope" && (
                <div className="space-y-5">
                    <div className="rounded-xl border border-line bg-sunken px-3 py-2.5">
                        <p className="text-[13px] font-semibold text-ink">Which records they may touch</p>
                        <p className="mt-0.5 text-[12px] text-ink-2">{scopeSummary}</p>
                        <p className="mt-1 text-[12px] text-ink-3">Leave a dimension empty for All. Once restricted, records with no value on that dimension fall outside it.</p>
                    </div>
                    {SCOPE_DIMENSIONS.map((d) => {
                        const chosen = draft.scope[d.key];
                        return (
                            <div key={d.key}>
                                <div className="flex items-center justify-between">
                                    <p className="text-[13px] font-medium text-ink">
                                        {d.label} <span className="ml-1 text-[12px] font-normal text-ink-3">{chosen.length === 0 ? "All" : `${chosen.length} selected`}</span>
                                    </p>
                                    {chosen.length > 0 && (
                                        <button type="button" className="text-[12px] text-brand hover:underline" onClick={() => set({ scope: { ...draft.scope, [d.key]: [] } })}>
                                            Clear
                                        </button>
                                    )}
                                </div>
                                <p className="text-[12px] text-ink-3">{d.hint}</p>
                                <p className={cx("mt-1 rounded px-2 py-1 text-[11px]", chosen.length > 0 && d.key !== "classes" && d.key !== "sections" ? "bg-warn-tint text-warn" : "text-ink-3")}>{d.staffEffect}</p>
                                <div className="mt-2 flex flex-wrap gap-1.5">
                                    {d.options.map((o) => {
                                        const on = chosen.includes(o.id);
                                        return (
                                            <button
                                                key={o.id}
                                                type="button"
                                                aria-pressed={on}
                                                onClick={() => set({ scope: { ...draft.scope, [d.key]: on ? chosen.filter((x) => x !== o.id) : [...chosen, o.id] } })}
                                                className={cx("h-7 rounded-full border px-3 text-[12px] font-medium transition-colors duration-100", on ? "border-transparent bg-brand text-white" : "border-transparent bg-fill text-ink-2 hover:bg-fill-2")}
                                            >
                                                {o.label}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}
        </Drawer>
    );
}
