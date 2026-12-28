"use client";

import { Suspense, useState, useEffect, useCallback, useMemo } from "react";
import {
  Check, ChevronDown, ChevronRight, Copy, Eye, Link2, Pencil, Smartphone,
  Trash2, UserCheck, UserMinus, UserPlus, UserRoundCog, Users, X,
} from "lucide-react";
import { TOP_ADMIN_ID } from "@/lib/top-admin";
import { DeleteStaffAccountModal } from "@/components/staff/DeleteStaffAccountModal";
import axios from "axios";
import Link from "next/link";
import api from "@/lib/api";
import { EXAMS_TILE, MANAGE_ASSIGNMENTS_KEY } from "@/lib/exam-access";
import { toast } from "react-hot-toast";
import { useAppSelector } from "@/store/hooks";
import { useAccessCatalog } from "@/hooks/use-access-catalog";
import { grantableCatalogModules, tileLabelInModule, type AccessCatalogTile } from "@/lib/nav-config";
import { StaffAppAccessSection } from "./StaffAppAccessSection";
import { usePeopleAccess } from "@/hooks/use-people-access";
import { useEmployeeAccess } from "../../hr/employees/_components/use-employee-access";
import { hrService, type Department } from "@/lib/hr.service";
import { campusesService, type Campus } from "@/lib/campuses.service";
import { confirmDeactivationRoutingImpact } from "@/lib/ticket-routing.service";
import { useAuth } from "@/context/AuthContext";
import {
  AmountInput,
  AllFiltersButton, Avatar, Banner, Button, CheckList, Checkbox, Drawer, MultiSelect, EmptyState,
  FieldLabel, FilterChips, FilterGroup, FilterLayout, FilterPill, FiltersPanel, IconButton, Modal,
  PageHeader, Panel, SearchPill, Select, Status, Tabs, Tag, ToggleTiles, buttonCls, cx, fieldCls,
  inputCls, rowCls, td, th, useFiltersPanel, type FilterChip, type FilterOption,
} from "@/components/ui";
import {
  STAFF_ROLES, roleLabel, usePeopleFilters,
  type PayrollState, type PersonStatus, type StaffRole,
} from "./_components/people-filters";

interface EmployeeProfileSummary {
  id: number;
  campus_id: number | null;
  department_id: number | null;
  staff_category_id: number | null;
  job_title: string | null;
  reporting_manager_id: number | null;
  join_date: string | null;
  monthly_pay: number | string | null;
  payroll_enabled: boolean;
  campuses: { campus_name: string } | null;
  departments: { id: number; name: string } | null;
  staff_categories: { id: number; name: string; code: string } | null;
  reporting_manager: { id: number; full_name: string | null } | null;
}

interface StaffUser {
  id: string;
  username: string;
  full_name: string;
  role: StaffRole;
  campus_id: number | null;
  is_active: boolean;
  created_at: string;
  campuses: { campus_name: string } | null;
  user_permissions: { id: number; granted: boolean; permissions: { key: string } }[];
  employee_profile: EmployeeProfileSummary | null;
}

interface TileActionRef {
  tileId: string;
  actionId: string;
}

/**
 * A user's universal data scope. An EMPTY array on a dimension means
 * UNRESTRICTED on that dimension, not "nothing" — mirrors UserScope in
 * src/store/slices/authSlice.ts and scope.types.ts on the backend.
 */
interface UserScope {
  campuses: number[];
  segments: number[];
  classes: number[];
  sections: number[];
  departments: number[];
  staffCategories: number[];
}

const EMPTY_SCOPE: UserScope = {
  campuses: [], segments: [], classes: [], sections: [],
  departments: [], staffCategories: [],
};

type ScopeDimension = keyof UserScope;

interface ScopeOption {
  id: number;
  label: string | null;
  code?: string | null;
  segmentId?: number | null;
  departmentId?: number | null;
  /** Departments only: its staff carry segments (the teaching department). */
  hasSegments?: boolean;
}

type ScopeOptions = Record<ScopeDimension, ScopeOption[]>;

/**
 * `staffEffect` says what restricting the dimension does to STAFF records —
 * shown on the Scope tab once the dimension is restricted. Mirrors
 * whereForEmployees in the backend's scope.types.ts: a restricted dimension
 * excludes employees with no value on it. Segments are academic, so most
 * non-teaching staff have none — the case people trip over.
 */
const SCOPE_DIMENSIONS: { key: ScopeDimension; label: string; hint: string; staffEffect: string }[] = [
  {
    key: "campuses",
    label: "Campuses",
    hint: "Which campuses' records they may touch",
    staffEffect: "Staff and students at the selected campuses only.",
  },
  {
    key: "segments",
    label: "Segments",
    hint: "Pre-primary, primary, secondary…",
    staffEffect:
      "Only staff with a segment set (teachers and some academic admin). Guards, maids, drivers, office and other support staff have none and will be hidden. Leave on All to include them.",
  },
  {
    key: "classes",
    label: "Classes",
    hint: "Narrowed by the chosen segments",
    staffEffect: "Students only; does not narrow staff.",
  },
  {
    key: "sections",
    label: "Sections",
    hint: "Sections within those classes",
    staffEffect: "Students only; does not narrow staff.",
  },
  {
    key: "departments",
    label: "Departments",
    hint: "Employee records only",
    staffEffect: "Staff in the selected departments only; staff with no department set will be hidden.",
  },
  {
    key: "staffCategories",
    label: "Staff categories",
    hint: "Narrowed by the chosen departments",
    staffEffect: "Staff in the selected categories only; staff with no category set will be hidden.",
  },
];

interface AccessPack {
  id: string;
  name: string;
  description: string | null;
  is_system: boolean;
  tileIds: string[];
  tileActions: TileActionRef[];
}

interface UserAccessState {
  role: StaffRole;
  roleTileIds: string[];
  packIds: string[];
  assignedPacks: { id: string; name: string }[];
  allPacks: AccessPack[];
  grants: { tileId: string; allow: boolean; note: string | null }[];
  actionGrants: { tileId: string; actionId: string; allow: boolean; note: string | null }[];
  scope: UserScope;
}

/** GET /v1/access/packs, as the create drawer reads it. */
interface PackRow {
  id: string;
  name: string;
  description: string | null;
  is_system: boolean;
  tiles?: { tile_id: string }[];
  tileActions?: TileActionRef[];
}

type DrawerTab = "identity" | "job" | "access" | "scope";

const DRAWER_TABS: { id: DrawerTab; label: string }[] = [
  { id: "identity", label: "Identity" },
  { id: "job", label: "Job" },
  { id: "access", label: "Access" },
  { id: "scope", label: "Scope" },
];

/** The API's message for a failed request, else the fallback. */
function apiMessage(error: unknown, fallback: string): string {
  const message = axios.isAxiosError<{ message?: string | string[] }>(error) ? error.response?.data?.message : undefined;
  if (Array.isArray(message)) return message.join(", ") || fallback;
  return message || fallback;
}

/** The campus a person counts under: their employee record's, else the account's own (as the API scopes it). */
const campusIdOf = (u: StaffUser) => (u.employee_profile ? u.employee_profile.campus_id : u.campus_id);
const campusNameOf = (u: StaffUser) =>
  (u.employee_profile ? u.employee_profile.campuses?.campus_name : u.campuses?.campus_name) ?? null;

type PeopleDim = "role" | "status" | "campus" | "department" | "payroll";

function AllowDeny({
  state, onAllow, onDeny, allowDisabled, allowTitle, small,
}: {
  state: "allowed" | "denied";
  onAllow: () => void;
  onDeny: () => void;
  allowDisabled?: boolean;
  allowTitle: string;
  small?: boolean;
}) {
  const size = small ? "h-6 w-6" : "h-7 w-7";
  const icon = small ? "h-3 w-3" : "h-3.5 w-3.5";
  return (
    <div className="flex shrink-0 gap-1">
      <button
        type="button"
        title={allowTitle}
        aria-label="Allow"
        aria-pressed={state === "allowed"}
        disabled={allowDisabled}
        onClick={onAllow}
        className={cx(size, "flex items-center justify-center rounded-lg border transition-colors duration-100 disabled:cursor-not-allowed disabled:opacity-40", state === "allowed" ? "border-ok bg-ok-tint text-ok" : "border-line text-ink-3 hover:text-ink")}
      >
        <Check className={icon} />
      </button>
      <button
        type="button"
        title="Deny"
        aria-label="Deny"
        aria-pressed={state === "denied"}
        onClick={onDeny}
        className={cx(size, "flex items-center justify-center rounded-lg border transition-colors duration-100", state === "denied" ? "border-bad bg-bad-tint text-bad" : "border-line text-ink-3 hover:text-ink")}
      >
        <X className={icon} />
      </button>
    </div>
  );
}

function SkeletonRows({ columns }: { columns: number }) {
  return (
    <>
      {Array.from({ length: 6 }, (_, i) => (
        <tr key={i}>
          <td className={td}>
            <span className="flex items-center gap-3">
              <span className="h-8 w-8 shrink-0 rounded-full bg-fill" />
              <span className="h-3 w-40 rounded bg-fill" />
            </span>
          </td>
          {Array.from({ length: columns - 1 }, (_, j) => (
            <td key={j} className={td}>
              <span className="block h-3 w-20 rounded bg-fill" />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

export default function PeopleAccessPage() {
  // The filters live in the URL, and reading it needs a Suspense boundary.
  return (
    <Suspense fallback={null}>
      <PeopleAccess />
    </Suspense>
  );
}

function PeopleAccess() {
  const caller = useAppSelector((s) => s.auth.user);
  const isSuperAdmin = caller?.role === "SUPER_ADMIN";
  const { impersonate } = useAuth();
  const [impersonatingId, setImpersonatingId] = useState<string | null>(null);
  const { catalog } = useAccessCatalog();
  const peopleAccess = usePeopleAccess();
  // "New person" calls the Employee Directory's own create route, so it is
  // gated by that tile's create action.
  const employeeAccess = useEmployeeAccess();
  // Pay is Employee Directory data: the API leaves it out without
  // schedule_pay.view, and refuses writing it without schedule_pay.edit
  // (TAFSD-373), so the Job tab follows the same two actions.
  const canSeePay = employeeAccess.can("schedule_pay.view");
  const canEditPay = employeeAccess.can("schedule_pay.edit");

  const [users, setUsers] = useState<StaffUser[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [tab, setTab] = useState<DrawerTab>("identity");
  const [selectedUser, setSelectedUser] = useState<StaffUser | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [identity, setIdentity] = useState({
    full_name: "",
    username: "",
    password: "",
    role: "EMPLOYEE" as StaffRole,
    is_active: true,
  });
  const [job, setJob] = useState({
    campus_id: "",
    department_id: "",
    staff_category_id: "",
    job_title: "",
    reporting_manager_id: "",
    join_date: "",
    monthly_pay: "",
    payroll_enabled: true,
  });
  const [campuses, setCampuses] = useState<Campus[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);

  const [access, setAccess] = useState<UserAccessState | null>(null);
  const [loadingAccess, setLoadingAccess] = useState(false);
  const [draftPackIds, setDraftPackIds] = useState<string[]>([]);
  const [draftGrants, setDraftGrants] = useState<Record<string, boolean>>({});
  /** Keyed `tileId#actionId` — the same address the session's effectiveActions uses. */
  const [draftActionGrants, setDraftActionGrants] = useState<Record<string, boolean>>({});
  const [expandedTiles, setExpandedTiles] = useState<Record<string, boolean>>({});
  const [draftScope, setDraftScope] = useState<UserScope>(EMPTY_SCOPE);
  const [loadedScope, setLoadedScope] = useState<UserScope>(EMPTY_SCOPE);
  const [scopeOptions, setScopeOptions] = useState<ScopeOptions | null>(null);

  const [revealUser, setRevealUser] = useState<StaffUser | null>(null);
  const [deletingUser, setDeletingUser] = useState<StaffUser | null>(null);
  const [revealedPassword, setRevealedPassword] = useState<string | null>(null);
  const [revealing, setRevealing] = useState(false);
  const [revealError, setRevealError] = useState<string | null>(null);
  const [revealCopied, setRevealCopied] = useState(false);

  const { filters, set: setFilter, toggle: toggleFilter, clear: clearFilters } = usePeopleFilters();
  const [panelOpen, setPanelOpen] = useFiltersPanel("people-access");
  // Pay is hidden without schedule_pay.view, so a payroll filter in a shared
  // link does nothing for them.
  const payrollFilter = useMemo(() => (canSeePay ? filters.payroll : []), [canSeePay, filters.payroll]);

  // Every tab is readable by anyone holding the tile. A tab is editable with
  // its own sub-permission, and never on your own account or a super admin's
  // (TAFSD-365) -- otherwise the drawer body is a disabled fieldset.
  const TAB_ACTION: Record<DrawerTab, string> = {
    identity: "identity.edit",
    job: "job.edit",
    access: "access.edit",
    scope: "scope.edit",
  };
  const visibleTabs: DrawerTab[] = ["identity", "job", "access", "scope"];
  const targetChangeable = peopleAccess.mayChange(selectedUser);
  const canEdit = !selectedUser || (targetChangeable && peopleAccess.can(TAB_ACTION[tab]));
  // A tab list that filters needs an activeTab fallback — `tab` can otherwise
  // point at a hidden tab (e.g. it defaults to "identity" on open) and the
  // drawer would render nothing.
  useEffect(() => {
    if (drawerOpen && visibleTabs.length > 0 && !visibleTabs.includes(tab)) {
      setTab(visibleTabs[0]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawerOpen, tab, visibleTabs.join(",")]);

  const fetchUsers = useCallback(async () => {
    setIsLoading(true);
    try {
      const { data } = await api.get("/v1/users");
      const list: StaffUser[] = data.data || [];
      setUsers(list);
      // An open panel compares against what is saved now, not what it opened with.
      setSelectedUser((open) => list.find((u) => u.id === open?.id) ?? open);
      setLoadFailed(false);
    } catch {
      toast.error("Failed to load people");
      setLoadFailed(true);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => { fetchUsers(); }, [fetchUsers]);

  useEffect(() => {
    campusesService.list().then(setCampuses).catch(() => undefined);
    hrService.listDepartments().then(setDepartments).catch(() => undefined);
    api.get("/v1/access/scope-options")
      .then(({ data }) => setScopeOptions((data.data ?? data) as ScopeOptions))
      .catch(() => undefined);
  }, []);

  // ─── Filters (CLAUDE.md Rule 1) ────────────────────────────────────────────
  // Every filter but `skip`, so each option's count says what picking it would show.
  const passes = useCallback(
    (u: StaffUser, skip?: PeopleDim) => {
      if (skip !== "role" && filters.roles.length && !filters.roles.includes(u.role)) return false;
      if (skip !== "status" && filters.statuses.length && !filters.statuses.includes(u.is_active ? "active" : "inactive")) return false;
      if (skip !== "campus" && filters.campusIds.length) {
        const id = campusIdOf(u);
        if (id == null || !filters.campusIds.includes(id)) return false;
      }
      if (skip !== "department" && filters.departmentIds.length) {
        const id = u.employee_profile?.department_id;
        if (id == null || !filters.departmentIds.includes(id)) return false;
      }
      if (skip !== "payroll" && payrollFilter.length && !payrollFilter.includes(u.employee_profile?.payroll_enabled ? "on" : "off")) return false;
      return true;
    },
    [filters, payrollFilter],
  );
  const countBy = (skip: PeopleDim, hit: (u: StaffUser) => boolean) => users.filter((u) => passes(u, skip) && hit(u)).length;
  // The search matches name and username over the people already loaded, as
  // the page always has (frontend only: no search endpoint for users).
  const [searchTerm, setSearchTerm] = useState("");
  const filteredUsers = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return users.filter((u) => passes(u) && (!q || u.full_name.toLowerCase().includes(q) || u.username.toLowerCase().includes(q)));
  }, [users, passes, searchTerm]);

  const roleOpts: Array<FilterOption<StaffRole>> = STAFF_ROLES
    .filter((r) => users.some((u) => u.role === r) || filters.roles.includes(r))
    .map((r) => ({ id: r, label: roleLabel(r), count: countBy("role", (u) => u.role === r) }));
  const statusOpts: Array<FilterOption<PersonStatus>> = [
    { id: "active", label: "Active", count: countBy("status", (u) => u.is_active) },
    { id: "inactive", label: "Inactive", count: countBy("status", (u) => !u.is_active) },
  ];
  const campusOpts: Array<FilterOption<number>> = campuses
    .filter((c) => users.some((u) => campusIdOf(u) === c.id) || filters.campusIds.includes(c.id))
    .map((c) => ({ id: c.id, label: c.campus_name, count: countBy("campus", (u) => campusIdOf(u) === c.id) }));
  const departmentOpts: Array<FilterOption<number>> = departments
    .filter((d) => users.some((u) => u.employee_profile?.department_id === d.id) || filters.departmentIds.includes(d.id))
    .map((d) => ({ id: d.id, label: d.name, count: countBy("department", (u) => u.employee_profile?.department_id === d.id) }));
  const payrollOpts: Array<FilterOption<PayrollState>> = [
    { id: "on", label: "On payroll", count: countBy("payroll", (u) => !!u.employee_profile?.payroll_enabled) },
    { id: "off", label: "Not on payroll", count: countBy("payroll", (u) => !u.employee_profile?.payroll_enabled) },
  ];

  const setCount = [filters.roles, filters.statuses, filters.campusIds, filters.departmentIds, payrollFilter].filter((l) => l.length > 0).length;
  const campusName = (id: number) => campuses.find((c) => c.id === id)?.campus_name ?? `Campus ${id}`;
  const departmentName = (id: number) => departments.find((d) => d.id === id)?.name ?? `Department ${id}`;
  const chips: FilterChip[] = [
    ...filters.roles.map((r) => ({ key: `r-${r}`, label: roleLabel(r), onRemove: () => toggleFilter("roles", r) })),
    ...filters.statuses.map((s) => ({ key: `s-${s}`, label: s === "active" ? "Active" : "Inactive", onRemove: () => toggleFilter("statuses", s) })),
    ...filters.campusIds.map((id) => ({ key: `c-${id}`, label: campusName(id), onRemove: () => toggleFilter("campusIds", id) })),
    ...filters.departmentIds.map((id) => ({ key: `d-${id}`, label: departmentName(id), onRemove: () => toggleFilter("departmentIds", id) })),
    ...payrollFilter.map((p) => ({ key: `p-${p}`, label: p === "on" ? "On payroll" : "Not on payroll", onRemove: () => toggleFilter("payroll", p) })),
  ];

  const staffCategories = useMemo(() => {
    const dept = departments.find((d) => String(d.id) === job.department_id);
    return dept?.staff_categories ?? [];
  }, [departments, job.department_id]);

  const loadAccess = async (userId: string) => {
    setLoadingAccess(true);
    try {
      const { data } = await api.get(`/v1/access/users/${userId}/access`);
      const state = data.data as UserAccessState;
      setAccess(state);
      setDraftPackIds(state.packIds);
      const grants: Record<string, boolean> = {};
      state.grants.forEach((g) => { grants[g.tileId] = g.allow; });
      setDraftGrants(grants);
      const actionGrants: Record<string, boolean> = {};
      (state.actionGrants ?? []).forEach((g) => { actionGrants[`${g.tileId}#${g.actionId}`] = g.allow; });
      setDraftActionGrants(actionGrants);
      const scope = { ...EMPTY_SCOPE, ...(state.scope ?? {}) };
      setDraftScope(scope);
      setLoadedScope(scope);
    } catch {
      toast.error("Failed to load access");
    } finally {
      setLoadingAccess(false);
    }
  };

  const openCreate = () => {
    setSelectedUser(null);
    setIdentity({ full_name: "", username: "", password: "", role: "EMPLOYEE", is_active: true });
    setJob({
      campus_id: "", department_id: "", staff_category_id: "", job_title: "",
      reporting_manager_id: "", join_date: "", monthly_pay: "", payroll_enabled: true,
    });
    setAccess(null);
    setDraftPackIds([]);
    setDraftGrants({});
    setDraftActionGrants({});
    setExpandedTiles({});
    setDraftScope(EMPTY_SCOPE);
    setLoadedScope(EMPTY_SCOPE);
    setTab("identity");
    setDrawerOpen(true);
    api.get("/v1/access/packs").then(({ data }) => {
      setAccess({
        role: "EMPLOYEE",
        roleTileIds: [],
        packIds: [],
        assignedPacks: [],
        allPacks: ((data.data || []) as PackRow[]).map((p) => ({
          id: p.id,
          name: p.name,
          description: p.description,
          is_system: p.is_system,
          tileIds: (p.tiles || []).map((t) => t.tile_id),
          tileActions: p.tileActions || [],
        })),
        grants: [],
        actionGrants: [],
        scope: EMPTY_SCOPE,
      });
    }).catch(() => undefined);
  };

  const openEdit = (user: StaffUser) => {
    setSelectedUser(user);
    setIdentity({
      full_name: user.full_name,
      username: user.username,
      password: "",
      role: user.role,
      is_active: user.is_active,
    });
    const ep = user.employee_profile;
    setJob({
      campus_id: ep?.campus_id ? String(ep.campus_id) : (user.campus_id ? String(user.campus_id) : ""),
      department_id: ep?.department_id ? String(ep.department_id) : "",
      staff_category_id: ep?.staff_category_id ? String(ep.staff_category_id) : "",
      job_title: ep?.job_title ?? "",
      reporting_manager_id: ep?.reporting_manager_id ? String(ep.reporting_manager_id) : "",
      join_date: ep?.join_date ? String(ep.join_date).slice(0, 10) : "",
      monthly_pay: ep?.monthly_pay != null ? String(ep.monthly_pay) : "",
      payroll_enabled: ep?.payroll_enabled ?? true,
    });
    setTab("identity");
    setDrawerOpen(true);
    void loadAccess(user.id);
  };

  const saveIdentity = async () => {
    if (!selectedUser) return;
    const deactivating = selectedUser.is_active && !identity.is_active;
    if (deactivating && isSuperAdmin && !(await confirmDeactivationRoutingImpact(selectedUser.id, selectedUser.full_name))) {
      return;
    }
    setSubmitting(true);
    try {
      await api.put(`/v1/users/${selectedUser.id}`, {
        full_name: identity.full_name,
        is_active: identity.is_active,
        password: identity.password || undefined,
        ...(identity.role !== selectedUser.role ? { role: identity.role } : {}),
      });
      toast.success("Identity saved");
      await fetchUsers();
    } catch (error) {
      toast.error(apiMessage(error, "Failed to save identity"));
    } finally {
      setSubmitting(false);
    }
  };

  const saveJob = async () => {
    if (!selectedUser) return;
    setSubmitting(true);
    try {
      const payload = {
        campus_id: job.campus_id ? Number(job.campus_id) : null,
        department_id: job.department_id ? Number(job.department_id) : null,
        staff_category_id: job.staff_category_id ? Number(job.staff_category_id) : null,
        job_title: job.job_title || null,
        join_date: job.join_date || null,
        // Only sent with the right to change pay; otherwise a job-only edit
        // would be refused for touching (or would blank) pay it cannot see.
        ...(canEditPay
          ? { monthly_pay: job.monthly_pay ? Number(job.monthly_pay) : null, payroll_enabled: job.payroll_enabled }
          : {}),
      };
      if (selectedUser.employee_profile) {
        await hrService.updateEmployee(selectedUser.employee_profile.id, payload);
      } else {
        await hrService.createEmployee({ ...payload, full_name: identity.full_name, user_id: selectedUser.id });
      }
      toast.success("Job assignment saved");
      await fetchUsers();
    } catch (error) {
      toast.error(apiMessage(error, "Failed to save job"));
    } finally {
      setSubmitting(false);
    }
  };

  const saveAccess = async () => {
    if (!selectedUser) return;
    setSubmitting(true);
    try {
      await api.put(`/v1/access/users/${selectedUser.id}/access`, {
        packIds: draftPackIds,
        tileGrants: Object.entries(draftGrants).map(([tileId, allow]) => ({ tileId, allow })),
        tileActionGrants: Object.entries(draftActionGrants).map(([key, allow]) => {
          const [tileId, actionId] = key.split("#");
          return { tileId, actionId, allow };
        }),
        // Omitted when untouched: the backend leaves scope alone without it,
        // and every send writes one audit row.
        ...(scopeDirty
          ? {
              scope: (() => {
                const out = collapseFullySelected(draftScope);
                if (!segmentsAllowed(out)) out.segments = [];
                return out;
              })(),
            }
          : {}),
      });
      toast.success(`${scopeDirty ? "Access and scope" : "Access"} saved — they will see changes after refresh`);
      await loadAccess(selectedUser.id);
    } catch (error) {
      toast.error(apiMessage(error, "Failed to save access"));
    } finally {
      setSubmitting(false);
    }
  };

  const createPerson = async () => {
    if (!identity.full_name.trim() || !identity.username.trim() || !identity.password) {
      toast.error("Full name, username and password are required");
      setTab("identity");
      return;
    }
    setSubmitting(true);
    try {
      await hrService.createEmployee({
        full_name: identity.full_name,
        campus_id: job.campus_id ? Number(job.campus_id) : undefined,
        department_id: job.department_id ? Number(job.department_id) : undefined,
        staff_category_id: job.staff_category_id ? Number(job.staff_category_id) : undefined,
        job_title: job.job_title || undefined,
        join_date: job.join_date || undefined,
        ...(canEditPay
          ? { monthly_pay: job.monthly_pay ? Number(job.monthly_pay) : undefined, payroll_enabled: job.payroll_enabled }
          : {}),
        portal_account: {
          username: identity.username,
          password: identity.password,
          role: identity.role,
          campus_id: job.campus_id ? Number(job.campus_id) : undefined,
        },
        packIds: draftPackIds,
        tileGrants: Object.entries(draftGrants).map(([tileId, allow]) => ({ tileId, allow })),
      });
      toast.success("Person created");
      setDrawerOpen(false);
      await fetchUsers();
    } catch (error) {
      toast.error(apiMessage(error, "Failed to create person"));
    } finally {
      setSubmitting(false);
    }
  };

  const toggleUserActive = async (user: StaffUser) => {
    if (user.is_active && isSuperAdmin && !(await confirmDeactivationRoutingImpact(user.id, user.full_name))) {
      return;
    }
    try {
      await api.put(`/v1/users/${user.id}`, { is_active: !user.is_active });
      setUsers((prev) => prev.map((u) => u.id === user.id ? { ...u, is_active: !u.is_active } : u));
    } catch {
      toast.error("Failed to toggle status");
    }
  };

  // TAFSD-809: delete an account created by mistake. Super admin only,
  // never their own login or the built-in system account, and another super
  // admin only for the top admin (TAFSD-875; the backend refuses those too).
  const reachesSuperAdmins = isSuperAdmin && caller?.id === TOP_ADMIN_ID;
  const canDeleteAccount = (u: StaffUser) =>
    isSuperAdmin && u.id !== caller?.id && u.username !== "_seed_actor" && (u.role !== "SUPER_ADMIN" || reachesSuperAdmins);
  const deletingRef = useMemo(() => (deletingUser ? { kind: "user" as const, id: deletingUser.id } : null), [deletingUser]);

  // TAFSD-361: super admin only, another super admin only for the top admin, never an inactive
  // account (the backend refuses those too). Not while already impersonating.
  const canImpersonate = (u: StaffUser) =>
    isSuperAdmin && !caller?.impersonator && u.id !== caller?.id && u.is_active && (u.role !== "SUPER_ADMIN" || reachesSuperAdmins);

  const startImpersonation = async (u: StaffUser) => {
    if (!window.confirm(`Sign in as ${u.full_name}? You will see exactly what they see until you exit. Everything you do is recorded under your name.`)) return;
    setImpersonatingId(u.id);
    try {
      await impersonate(u.id);
    } catch (error) {
      toast.error(apiMessage(error, "Could not impersonate this user."));
      setImpersonatingId(null);
    }
  };

  const openRevealPassword = async (user: StaffUser) => {
    setRevealUser(user);
    setRevealedPassword(null);
    setRevealError(null);
    setRevealCopied(false);
    setRevealing(true);
    try {
      const { data } = await api.get(`/v1/users/${user.id}/reveal-password`);
      setRevealedPassword(data.data.password);
    } catch (error) {
      setRevealError(apiMessage(error, "Failed to reveal password."));
    } finally {
      setRevealing(false);
    }
  };

  /**
   * Two states only: allowed or not (TAFSD-284). Web tiles are not allowed
   * until explicitly ticked — the backend no longer lets a role or pack surface
   * them. Staff App tabs still follow the self-service pack until overridden.
   */
  /**
   * Packs carry Staff App tabs only: a web tile left in a pack gives nothing
   * (TAFSD-374), so packs are never shown as a source of web access here.
   */
  const isAppTile = (tileId: string) =>
    (catalog?.modules ?? []).some((m) => m.tiles.some((t) => t.id === tileId && t.surface === "staff_app"));

  const isInherited = (tileId: string) =>
    (access?.roleTileIds ?? []).includes(tileId) ||
    (access?.allPacks ?? []).some((p) => draftPackIds.includes(p.id) && p.tileIds.includes(tileId));

  const tileState = (tile: AccessCatalogTile): "allowed" | "denied" => {
    if (tile.id in draftGrants) return draftGrants[tile.id] ? "allowed" : "denied";
    if ((tile.surface ?? "web") === "web") return "denied";
    return isInherited(tile.id) ? "allowed" : "denied";
  };

  const tileSources = (tileId: string): string[] => {
    const sources: string[] = [];
    if (access?.roleTileIds.includes(tileId)) sources.push(`Role (${roleLabel(access?.role ?? identity.role)})`);
    if (isAppTile(tileId)) {
      (access?.allPacks ?? [])
        .filter((p) => draftPackIds.includes(p.id) && p.tileIds.includes(tileId))
        .forEach((p) => sources.push(p.name));
    }
    return sources;
  };

  /**
   * State of one sub-permission. `off` means the tile itself is not held, in
   * which case the action is unreachable no matter what is granted here.
   */
  const actionState = (
    tile: AccessCatalogTile,
    action: { id: string; default: boolean },
  ): "allowed" | "denied" => {
    const key = `${tile.id}#${action.id}`;
    if (key in draftActionGrants) return draftActionGrants[key] ? "allowed" : "denied";
    if (tileState(tile) === "denied") return "denied";
    if (action.default) return "allowed";
    const fromPack = isAppTile(tile.id) && (access?.allPacks ?? []).some(
      (p) => draftPackIds.includes(p.id) &&
        (p.tileActions ?? []).some((a) => a.tileId === tile.id && a.actionId === action.id),
    );
    return fromPack ? "allowed" : "denied";
  };


  const scopeDirty = useMemo(
    () => SCOPE_DIMENSIONS.some(({ key }) => {
      const a = [...(draftScope[key] ?? [])].sort();
      const b = [...(loadedScope[key] ?? [])].sort();
      return a.length !== b.length || a.some((v, i) => v !== b[i]);
    }),
    [draftScope, loadedScope],
  );

  /**
   * Options for one dimension, narrowed by its parent dimension when that
   * parent is restricted — classes by segment, staff categories by department.
   */
  const optionsFor = (dim: ScopeDimension): ScopeOption[] => {
    const all = scopeOptions?.[dim] ?? [];
    if (dim === "classes" && draftScope.segments.length > 0) {
      return all.filter((o) => o.segmentId != null && draftScope.segments.includes(o.segmentId));
    }
    if (dim === "staffCategories" && draftScope.departments.length > 0) {
      return all.filter((o) => o.departmentId != null && draftScope.departments.includes(o.departmentId));
    }
    return all;
  };

  /**
   * Every option ticked means "All", so store it that way. The two differ:
   * once a dimension is restricted, records with no value on it fall outside
   * it — ticking all six segments hid every maid, driver and admin (they have
   * no segment) from attendance, while "All" includes them.
   */
  const collapseFullySelected = (scope: UserScope): UserScope => {
    const out: UserScope = { ...scope };
    for (const dim of Object.keys(out) as ScopeDimension[]) {
      const all = scopeOptions?.[dim] ?? [];
      if (all.length > 0 && all.every((o) => out[dim].includes(o.id))) out[dim] = [];
    }
    return out;
  };

  /**
   * Segments are academic — only teaching staff have one — so a segment
   * restriction is only allowed when Departments is "All" or includes a
   * segment-bearing department. The backend enforces the same rule. An older
   * backend that doesn't send `hasSegments` never blocks.
   */
  const teachingDepartments = (scopeOptions?.departments ?? []).filter((d) => d.hasSegments);
  const segmentsAllowed = (scope: UserScope) =>
    scope.departments.length === 0 ||
    !(scopeOptions?.departments ?? []).some((d) => d.hasSegments !== undefined) ||
    scope.departments.some((id) => teachingDepartments.some((d) => d.id === id));

  const toggleScopeId = (dim: ScopeDimension, id: number) => {
    setDraftScope((prev) => {
      const on = prev[dim].includes(id);
      const next: UserScope = {
        ...prev,
        [dim]: on ? prev[dim].filter((v) => v !== id) : [...prev[dim], id],
      };
      // Drop children that just fell outside their narrowed parent, or they
      // would stay selected while invisible in the picker.
      if (dim === "segments" && next.segments.length > 0) {
        const allowed = new Set(
          (scopeOptions?.classes ?? [])
            .filter((c) => c.segmentId != null && next.segments.includes(c.segmentId))
            .map((c) => c.id),
        );
        next.classes = next.classes.filter((c) => allowed.has(c));
      }
      if (dim === "departments" && next.departments.length > 0) {
        const allowed = new Set(
          (scopeOptions?.staffCategories ?? [])
            .filter((c) => c.departmentId != null && next.departments.includes(c.departmentId))
            .map((c) => c.id),
        );
        next.staffCategories = next.staffCategories.filter((c) => allowed.has(c));
      }
      const collapsed = collapseFullySelected(next);
      if (!segmentsAllowed(collapsed)) collapsed.segments = [];
      return collapsed;
    });
  };

  const scopeSummary = useMemo(() => {
    const parts = SCOPE_DIMENSIONS
      .filter(({ key }) => draftScope[key].length > 0)
      .map(({ key, label }) => `${label.toLowerCase()} (${draftScope[key].length})`);
    return parts.length === 0
      ? "Unrestricted: this person can reach every record the tiles allow."
      : `Restricted to ${parts.join(" and ")}. Dimensions narrow each other.`;
  }, [draftScope]);

  const catalogModules = grantableCatalogModules(catalog);
  // Academic and EC tiles share names inside Finance (TAFSD-689); a repeated name carries its group.
  const tileLabel = (tile: AccessCatalogTile) =>
    tileLabelInModule(tile, catalogModules.find((m) => m.id === tile.module)?.tiles ?? []);
  // Staff App tabs are tiles too, but they are drawn in their own section so
  // nobody mistakes "Payroll" the app tab (own payslips) for Payroll the web tile
  // tile (everyone's salaries). Older backends send no `surface`: treat as web.
  const webModules = catalogModules.filter((m) => m.tiles.every((t) => (t.surface ?? "web") === "web"));
  const staffAppTiles = catalogModules.flatMap((m) => m.tiles.filter((t) => t.surface === "staff_app"));
  const selfServicePack = (access?.allPacks ?? []).find((p) =>
    p.tileIds.some((id) => staffAppTiles.some((t) => t.id === id)),
  );

  /**
   * One tile row with its Allow / Deny control and, when it has any, its
   * expandable sub-permissions. Shared by the web modules and the Staff App
   * section so both behave identically.
   */
  const renderTileRow = (tile: AccessCatalogTile) => {
    const state = tileState(tile);
    const sources = tileSources(tile.id);
    const actions = tile.actions ?? [];
    // Read-only viewers cannot click the expander (it sits in the disabled
    // fieldset), so show every sub-permission to them.
    const expanded = !canEdit || !!expandedTiles[tile.id];
    const overrideCount = actions.filter((a) => `${tile.id}#${a.id}` in draftActionGrants).length;
    const canGive = peopleAccess.canGiveTile(tile.id);
    return (
      <li key={tile.id}>
        <div className="flex items-center gap-2 px-2 py-2">
          {actions.length > 0 ? (
            <button
              type="button"
              title={expanded ? "Hide sub-permissions" : "Show sub-permissions"}
              aria-expanded={expanded}
              onClick={() => setExpandedTiles((e) => ({ ...e, [tile.id]: !expanded }))}
              className="shrink-0 rounded-lg p-1 text-ink-3 hover:bg-fill hover:text-ink"
            >
              {expanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
            </button>
          ) : (
            <span className="w-[22px] shrink-0" />
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-medium text-ink">
              {tileLabel(tile)}
              {actions.length > 0 && (
                <span className="ml-2 text-[11px] font-normal text-ink-3">
                  {overrideCount > 0 ? `${overrideCount} override${overrideCount > 1 ? "s" : ""}` : `${actions.length} sub-permissions`}
                </span>
              )}
            </p>
            {state === "allowed" && !(tile.id in draftGrants) && sources.length > 0 && (
              <p className="text-[11px] text-ink-3 sm:truncate">via {sources.join(", ")}</p>
            )}
          </div>
          <AllowDeny
            state={state}
            allowTitle={canGive ? "Allow" : "You can only give tiles you hold yourself"}
            allowDisabled={state !== "allowed" && !canGive}
            onAllow={() => setDraftGrants((g) => ({ ...g, [tile.id]: true }))}
            onDeny={() => {
              setDraftGrants((g) => ({ ...g, [tile.id]: false }));
              if (tile.id === EXAMS_TILE && draftActionGrants[MANAGE_ASSIGNMENTS_KEY])
                setDraftActionGrants(g => ({ ...g, [MANAGE_ASSIGNMENTS_KEY]: false }));
            }}
          />
        </div>

        {expanded && actions.length > 0 && (
          <ul className="mb-2 ml-8 mr-2 border-l border-line pl-3">
            {state === "denied" && (
              <li className="py-1 text-[11px] font-medium text-warn">
                The tile itself is not granted; these do nothing until it is.
              </li>
            )}
            {actions.map((action) => {
              const aState = actionState(tile, action);
              const key = `${tile.id}#${action.id}`;
              const delegation = key === MANAGE_ASSIGNMENTS_KEY;
              const needsView = delegation && (state !== "allowed" || draftActionGrants[EXAMS_TILE + "#view"] === false);
              const canGiveAction = !needsView && peopleAccess.canGiveAction(tile.id, action.id);
              return (
                <li key={key} className="flex items-center gap-2 py-1">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[12px] font-medium text-ink">
                      {action.label}
                      {action.default && <span className="ml-2 rounded-md bg-fill px-1.5 py-px text-[11px] font-medium text-ink-3">Default</span>}
                    </p>
                    {action.description && (
                      <p className={cx("text-[11px] text-ink-3", !delegation && "sm:truncate")}>{action.description}</p>
                    )}
                  </div>
                  <AllowDeny
                    small
                    state={aState}
                    allowTitle={canGiveAction ? "Allow" : needsView ? "Allow Exams and View exam runs first" :
                      delegation ? "Only Super Admin can delegate assignments" : "You can only give sub-permissions you hold yourself"}
                    allowDisabled={aState !== "allowed" && !canGiveAction}
                    onAllow={() => setDraftActionGrants((g) => ({ ...g, [key]: true }))}
                    onDeny={() => setDraftActionGrants(g => ({
                      ...g, [key]: false,
                      ...(key === EXAMS_TILE + "#view" && g[MANAGE_ASSIGNMENTS_KEY] && { [MANAGE_ASSIGNMENTS_KEY]: false }),
                    }))}
                  />
                </li>
              );
            })}
          </ul>
        )}
      </li>
    );
  };

  const filtersPanel = (
    <FiltersPanel id="people-access-filters" setCount={setCount} onClear={clearFilters} onClose={() => setPanelOpen(false)}>
      <FilterGroup label="Role" empty="Any role" set={filters.roles.length > 0}>
        <CheckList options={roleOpts} value={filters.roles} onToggle={(r) => toggleFilter("roles", r)} />
      </FilterGroup>
      <FilterGroup label="Status" empty="Active and inactive" set={filters.statuses.length > 0}>
        <ToggleTiles options={statusOpts} value={filters.statuses} onToggle={(s) => toggleFilter("statuses", s)} unit="people" />
      </FilterGroup>
      <FilterGroup label="Campus" empty="Any campus" set={filters.campusIds.length > 0}>
        {campusOpts.length <= 4 ? (
          <ToggleTiles options={campusOpts} value={filters.campusIds} onToggle={(id) => toggleFilter("campusIds", id)} unit="people" />
        ) : (
          <CheckList options={campusOpts} value={filters.campusIds} onToggle={(id) => toggleFilter("campusIds", id)} />
        )}
      </FilterGroup>
      <FilterGroup label="Department">
        <MultiSelect label="Department" placeholder="Any department" options={departmentOpts} value={filters.departmentIds} onToggle={(id) => toggleFilter("departmentIds", id)} onClear={() => setFilter("departmentIds", [])} />
      </FilterGroup>
      {canSeePay && (
        <FilterGroup label="Payroll" empty="Either" set={payrollFilter.length > 0}>
          <CheckList options={payrollOpts} value={payrollFilter} onToggle={(p) => toggleFilter("payroll", p)} />
        </FilterGroup>
      )}
    </FiltersPanel>
  );

  const columns = canSeePay ? 7 : 6;
  const saveLabel = DRAWER_TABS.find((t) => t.id === tab)?.label.toLowerCase() ?? tab;

  return (
    <div className="space-y-6 pb-16">
      <PageHeader
        title="People & Access"
        subtitle="Create a person, set their job, and grant TAFSync tiles in one place."
        actions={
          employeeAccess.can("create") && (
            <Button variant="cta" onClick={openCreate}>
              <UserPlus className="h-4 w-4" aria-hidden /> New person
            </Button>
          )
        }
      />

      <FilterLayout open={panelOpen} onClose={() => setPanelOpen(false)} panel={filtersPanel}>
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <SearchPill value={searchTerm} onChange={setSearchTerm} placeholder="Search by name or username…" label="Search people" />
            <FilterPill label="Role" value={filters.roles} options={roleOpts} placeholder="Any role" onToggle={(r) => toggleFilter("roles", r)} onClear={() => setFilter("roles", [])} />
            <FilterPill label="Status" value={filters.statuses} options={statusOpts} placeholder="Active and inactive" onToggle={(s) => toggleFilter("statuses", s)} onClear={() => setFilter("statuses", [])} />
            <FilterPill label="Campus" value={filters.campusIds} options={campusOpts} placeholder="Any campus" onToggle={(id) => toggleFilter("campusIds", id)} onClear={() => setFilter("campusIds", [])} />
            <AllFiltersButton open={panelOpen} count={setCount} onClick={() => setPanelOpen(!panelOpen)} controls="people-access-filters" />
          </div>
          <FilterChips chips={chips} onClearAll={clearFilters} trailing={isLoading && users.length === 0 ? undefined : `${filteredUsers.length} of ${users.length} people`} />
        </div>

        <Panel className="overflow-hidden">
          {loadFailed && users.length === 0 && !isLoading ? (
            <EmptyState icon={Users} title="People could not be loaded" action={<Button onClick={() => void fetchUsers()}>Try again</Button>} />
          ) : !isLoading && users.length === 0 ? (
            <EmptyState
              icon={Users}
              title="No people yet"
              action={employeeAccess.can("create") ? <Button variant="primary" onClick={openCreate}><UserPlus className="h-4 w-4" aria-hidden /> New person</Button> : undefined}
            />
          ) : !isLoading && filteredUsers.length === 0 ? (
            <EmptyState
              title={searchTerm.trim() ? `No people match “${searchTerm.trim()}”` : "No people match these filters"}
              action={<Button onClick={() => { setSearchTerm(""); clearFilters(); }}><X className="h-4 w-4" aria-hidden /> Clear search and filters</Button>}
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] border-collapse">
                <thead>
                  <tr>
                    <th className={th}>Person</th>
                    <th className={th}>Role</th>
                    <th className={th}>Department</th>
                    <th className={th}>Campus</th>
                    <th className={th}>Status</th>
                    {canSeePay && <th className={th}>Payroll</th>}
                    <th className={cx(th, "w-[1%]")}><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {isLoading && users.length === 0 ? (
                    <SkeletonRows columns={columns} />
                  ) : (
                    filteredUsers.map((u) => (
                      <tr key={u.id} className={cx(rowCls, "cursor-pointer")} onClick={() => openEdit(u)}>
                        <td className={td}>
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); openEdit(u); }}
                            className="flex min-w-0 items-center gap-3 text-left"
                          >
                            <Avatar name={u.full_name} />
                            <span className="min-w-0">
                              <span className="block truncate font-medium text-ink">{u.full_name}</span>
                              <span className="block truncate text-[12px] tabular-nums text-ink-3">{u.username}</span>
                            </span>
                          </button>
                        </td>
                        <td className={td}><Tag>{roleLabel(u.role)}</Tag></td>
                        <td className={cx(td, "text-ink-2")}>{u.employee_profile?.departments?.name ?? "—"}</td>
                        <td className={cx(td, "text-ink-2")}>{campusNameOf(u) ?? "—"}</td>
                        <td className={td}>
                          <Status tone={u.is_active ? "ok" : "muted"}>{u.is_active ? "Active" : "Inactive"}</Status>
                        </td>
                        {canSeePay && (
                          <td className={cx(td, "text-ink-2")}>
                            {u.employee_profile ? (u.employee_profile.payroll_enabled ? "On payroll" : "Not on payroll") : "—"}
                          </td>
                        )}
                        <td className={td} onClick={(e) => e.stopPropagation()}>
                          <div className="flex justify-end gap-0.5">
                            {canImpersonate(u) && (
                              <IconButton icon={UserRoundCog} label="Impersonate" onClick={() => startImpersonation(u)} disabled={impersonatingId !== null} />
                            )}
                            {peopleAccess.can("identity.edit") && peopleAccess.mayChange(u) && (
                              <IconButton icon={Pencil} label="Edit role and details" onClick={() => openEdit(u)} />
                            )}
                            {peopleAccess.can("reveal_password") && peopleAccess.mayChange(u) && (
                              <IconButton icon={Eye} label="Reveal password" onClick={() => openRevealPassword(u)} />
                            )}
                            {peopleAccess.can("identity.edit") && peopleAccess.mayChange(u) && (
                              <IconButton icon={u.is_active ? UserMinus : UserCheck} label={u.is_active ? "Deactivate" : "Activate"} onClick={() => toggleUserActive(u)} />
                            )}
                            {canDeleteAccount(u) && (
                              <IconButton icon={Trash2} label="Delete account" className="hover:text-bad" onClick={() => setDeletingUser(u)} />
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </FilterLayout>

      {drawerOpen && (
        <Drawer
          title={selectedUser ? selectedUser.full_name : "New person"}
          subtitle={selectedUser ? selectedUser.username : "Login, job and tiles in one create"}
          width={600}
          // Escape on the password sheet above closes only that sheet.
          onClose={() => { if (!revealUser) setDrawerOpen(false); }}
          tabs={<Tabs tabs={DRAWER_TABS.filter((t) => visibleTabs.includes(t.id))} value={tab} onChange={setTab} />}
          footer={
            !canEdit ? (
              <p className="mr-auto self-center text-[13px] text-ink-2">
                {!targetChangeable
                  ? selectedUser?.id === caller?.id
                    ? "This is your own account. Only a super admin can change it."
                    : selectedUser?.id === TOP_ADMIN_ID
                      ? "This account is above other super admins. Only its owner can change it."
                      : "This is a super admin's account. Only a super admin can change it."
                  : `Read-only. You do not have permission to change ${saveLabel}.`}
              </p>
            ) : (
              <>
                <Button onClick={() => setDrawerOpen(false)}>Cancel</Button>
                {selectedUser ? (
                  <Button
                    variant="primary"
                    disabled={submitting}
                    onClick={() => (tab === "identity" ? saveIdentity() : tab === "job" ? saveJob() : saveAccess())}
                  >
                    {submitting ? "Saving…" : `Save ${saveLabel}`}
                  </Button>
                ) : (
                  <Button variant="primary" disabled={submitting} onClick={createPerson}>
                    {submitting ? "Creating…" : "Create person"}
                  </Button>
                )}
              </>
            )
          }
        >
          <fieldset disabled={!canEdit} className="m-0 min-w-0 space-y-4 border-0 p-0">
            {tab === "identity" && visibleTabs.includes("identity") && (
              <>
                <div>
                  <FieldLabel htmlFor="pa-full-name">Full name</FieldLabel>
                  <input id="pa-full-name" value={identity.full_name} onChange={(e) => setIdentity({ ...identity, full_name: e.target.value })} className={inputCls} />
                </div>
                <div>
                  <FieldLabel htmlFor="pa-username">Username</FieldLabel>
                  <input id="pa-username" value={identity.username} disabled={!!selectedUser} onChange={(e) => setIdentity({ ...identity, username: e.target.value })} className={cx(inputCls, "tabular-nums")} />
                </div>
                <div>
                  <FieldLabel htmlFor="pa-password">{selectedUser ? "New password (optional)" : "Password"}</FieldLabel>
                  <input id="pa-password" type="password" value={identity.password} onChange={(e) => setIdentity({ ...identity, password: e.target.value })} className={inputCls} />
                </div>
                <div>
                  <FieldLabel htmlFor="pa-role">Base role</FieldLabel>
                  <Select id="pa-role" value={identity.role} onChange={(v) => setIdentity({ ...identity, role: v as StaffRole })}>
                    {STAFF_ROLES
                      // Only a super admin can make a super admin; the API also
                      // refuses any role carrying permissions the caller lacks.
                      .filter((r) => isSuperAdmin || r !== "SUPER_ADMIN" || identity.role === "SUPER_ADMIN")
                      .map((r) => <option key={r} value={r}>{roleLabel(r)}</option>)}
                  </Select>
                </div>
                {selectedUser && (
                  <label className="flex items-center gap-2 text-[13px] text-ink">
                    <Checkbox checked={identity.is_active} onChange={(v) => setIdentity({ ...identity, is_active: v })} label="Active" />
                    Active
                  </label>
                )}
                {selectedUser && peopleAccess.can("reveal_password") && targetChangeable && (
                  <Button size="sm" variant="ghost" onClick={() => openRevealPassword(selectedUser)}>
                    <Eye className="h-3.5 w-3.5" aria-hidden /> Reveal password
                  </Button>
                )}
              </>
            )}

            {tab === "job" && visibleTabs.includes("job") && (
              <>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <FieldLabel htmlFor="pa-campus">Campus</FieldLabel>
                    <Select id="pa-campus" value={job.campus_id} onChange={(v) => setJob({ ...job, campus_id: v })}>
                      <option value="">Not set</option>
                      {campuses.map((c) => <option key={c.id} value={c.id}>{c.campus_name}</option>)}
                    </Select>
                  </div>
                  <div>
                    <FieldLabel htmlFor="pa-department">Department</FieldLabel>
                    <Select id="pa-department" value={job.department_id} onChange={(v) => setJob({ ...job, department_id: v, staff_category_id: "" })}>
                      <option value="">Not set</option>
                      {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                    </Select>
                  </div>
                  <div>
                    <FieldLabel htmlFor="pa-category">Staff category</FieldLabel>
                    <Select id="pa-category" value={job.staff_category_id} onChange={(v) => setJob({ ...job, staff_category_id: v })}>
                      <option value="">Not set</option>
                      {staffCategories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </Select>
                  </div>
                  <div>
                    <FieldLabel htmlFor="pa-job-title">Job title</FieldLabel>
                    <input id="pa-job-title" value={job.job_title} onChange={(e) => setJob({ ...job, job_title: e.target.value })} className={inputCls} />
                  </div>
                  <div>
                    <FieldLabel htmlFor="pa-join-date">Join date</FieldLabel>
                    <input id="pa-join-date" type="date" value={job.join_date} onChange={(e) => setJob({ ...job, join_date: e.target.value })} className={cx(inputCls, "tabular-nums")} />
                  </div>
                  {/* TAFSD-327: set by a super admin on the Reporting Hierarchy page. */}
                  {selectedUser?.employee_profile && (
                    <div>
                      <FieldLabel>Reporting manager</FieldLabel>
                      <div className={cx(fieldCls, "flex h-9 w-full items-center border-transparent bg-sunken px-3 text-ink")} title="Set by a super admin in Reporting Hierarchy">
                        {selectedUser.employee_profile.reporting_manager?.full_name || "Not set"}
                      </div>
                      <p className="mt-1 text-[12px] text-ink-3">Set in Reporting Hierarchy.</p>
                    </div>
                  )}
                </div>
                {canSeePay && (
                  <fieldset disabled={!canEditPay} className="m-0 grid min-w-0 gap-4 border-0 p-0 sm:grid-cols-2">
                    <div>
                      <FieldLabel htmlFor="pa-monthly-pay">Monthly pay (PKR)</FieldLabel>
                      <AmountInput
                        id="pa-monthly-pay"
                        value={job.monthly_pay}
                        onChange={(e) => setJob({ ...job, monthly_pay: e.target.value, payroll_enabled: e.target.value ? job.payroll_enabled : false })}
                        className={cx(inputCls, "tabular-nums")}
                      />
                    </div>
                    <label className="flex items-center gap-2 self-end pb-2 text-[13px] text-ink">
                      <Checkbox checked={job.payroll_enabled} onChange={(v) => setJob({ ...job, payroll_enabled: v })} label="On payroll" />
                      On payroll
                    </label>
                  </fieldset>
                )}
                {selectedUser?.employee_profile && (
                  <Link href={`/hr/employees/${selectedUser.employee_profile.id}`} className={buttonCls("ghost", "sm")}>
                    <Link2 className="h-3.5 w-3.5" aria-hidden /> Open full HR profile
                  </Link>
                )}
              </>
            )}

            {tab === "access" && visibleTabs.includes("access") && (
              <div className="space-y-5">
                {loadingAccess && <p className="text-[13px] text-ink-3">Loading access…</p>}
                <p className="flex flex-wrap items-center gap-2 text-[12px] text-ink-3">
                  <Tag>{roleLabel(selectedUser?.role ?? identity.role)}</Tag>
                  Role baseline stays; packs and tiles add on top.
                </p>
                <div>
                  <p className="mb-2 text-[13px] font-semibold text-ink">Access packs</p>
                  <div className="flex flex-wrap gap-1.5">
                    {(access?.allPacks ?? []).map((p) => {
                      const on = draftPackIds.includes(p.id);
                      // A pack can only be given if you hold everything in it.
                      // Only the pack's Staff App tabs count; web tiles left in
                      // an old pack give nothing (TAFSD-374).
                      const givable =
                        p.tileIds.filter(isAppTile).every(peopleAccess.canGiveTile) &&
                        (p.tileActions ?? [])
                          .filter((x) => isAppTile(x.tileId))
                          .every((x) => peopleAccess.canGiveAction(x.tileId, x.actionId));
                      return (
                        <button
                          key={p.id}
                          type="button"
                          aria-pressed={on}
                          disabled={!on && !givable}
                          onClick={() => setDraftPackIds((prev) => on ? prev.filter((id) => id !== p.id) : [...prev, p.id])}
                          title={!on && !givable ? "This pack holds access you do not have, so you cannot give it" : p.id === selfServicePack?.id ? "Carries the TAFS Staff App tabs every employee gets" : undefined}
                          className={cx(
                            "inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium transition-colors duration-100 disabled:cursor-not-allowed disabled:opacity-40",
                            on ? "bg-brand-ink text-white hover:bg-brand-ink-2" : "bg-fill text-ink-2 hover:bg-fill-2",
                          )}
                        >
                          {p.id === selfServicePack?.id && <Smartphone className="h-3.5 w-3.5" aria-hidden />}
                          {p.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
                {webModules.map((mod) => (
                  <div key={mod.id}>
                    <p className="mb-1.5 px-1 text-[12px] font-medium capitalize text-ink-3">{mod.id.replace(/-/g, " ")}</p>
                    <ul className="divide-y divide-line rounded-xl border border-line">
                      {mod.tiles.map(renderTileRow)}
                    </ul>
                  </div>
                ))}

                {staffAppTiles.length > 0 && (
                  <StaffAppAccessSection
                    tiles={staffAppTiles}
                    renderTileRow={renderTileRow}
                    packName={selfServicePack?.name}
                    packAssigned={!!selfServicePack && draftPackIds.includes(selfServicePack.id)}
                    roleGrantingTabs={
                      staffAppTiles.some((t) => access?.roleTileIds.includes(t.id))
                        ? (access?.role ?? identity.role)
                        : undefined
                    }
                  />
                )}
              </div>
            )}

            {tab === "scope" && visibleTabs.includes("scope") && (
              <div className="space-y-5">
                {!selectedUser && (
                  <p className="text-[13px] text-ink-3">Create the person first, then set their scope.</p>
                )}
                <div className="rounded-xl bg-sunken px-3 py-2.5">
                  <p className="text-[13px] font-semibold text-ink">Which records they may touch</p>
                  <p className="mt-0.5 text-[12px] text-ink-2">{scopeSummary}</p>
                  <p className="mt-1 text-[12px] text-ink-3">Empty means All. Once restricted, records with no value on it fall outside it.</p>
                </div>
                {draftScope.segments.length > 0 && (
                  <Banner tone="warn" title="Only staff with a segment are included">
                    Guards, maids, drivers and other support staff drop out of their staff lists and attendance. Clear Segments to include them.
                  </Banner>
                )}
                {!scopeOptions && <p className="text-[13px] text-ink-3">Loading scope options…</p>}
                {scopeOptions && SCOPE_DIMENSIONS.map(({ key, label, hint, staffEffect }) => {
                  const options = optionsFor(key);
                  const chosen = draftScope[key];
                  const narrowsStaff = key !== "classes" && key !== "sections";
                  return (
                    <div key={key}>
                      <div className="flex items-center justify-between gap-3">
                        <p className="text-[13px] font-medium text-ink">
                          {label}
                          <span className={cx("ml-2 text-[12px] font-normal", chosen.length === 0 ? "text-ink-3" : "text-brand")}>
                            {chosen.length === 0 ? "All" : `${chosen.length} selected`}
                          </span>
                        </p>
                        {chosen.length > 0 && (
                          <button type="button" onClick={() => setDraftScope((p) => ({ ...p, [key]: [] }))} className="text-[12px] font-semibold text-brand hover:underline">
                            Clear
                          </button>
                        )}
                      </div>
                      <p className="text-[12px] text-ink-3" title={staffEffect}>{hint}</p>
                      {chosen.length > 0 && (
                        <p className={cx("mt-1 rounded-md px-2 py-1 text-[12px]", narrowsStaff ? "bg-warn-tint text-warn" : "text-ink-3")}>
                          {staffEffect}
                        </p>
                      )}
                      {key === "segments" && !segmentsAllowed(draftScope) && (
                        <p className="mt-1 rounded-md bg-sunken px-2 py-1 text-[12px] text-ink-2">
                          Segments only apply to teaching staff. Add{" "}
                          <span className="font-semibold text-ink">{teachingDepartments.map((d) => d.label).join(" / ") || "the teaching department"}</span>{" "}
                          to Departments to restrict by segment.
                        </p>
                      )}
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {options.length === 0 && <span className="text-[12px] text-ink-3">Nothing to pick.</span>}
                        {options.map((o) => {
                          const on = chosen.includes(o.id);
                          return (
                            <button
                              key={o.id}
                              type="button"
                              aria-pressed={on}
                              onClick={() => toggleScopeId(key, o.id)}
                              disabled={key === "segments" && !segmentsAllowed(draftScope)}
                              title={key === "segments" && !segmentsAllowed(draftScope) ? "Add a teaching department to Departments first" : undefined}
                              className={cx(
                                "h-7 rounded-full px-3 text-[12px] font-medium transition-colors duration-100 disabled:cursor-not-allowed disabled:opacity-40",
                                on ? "bg-brand-ink text-white hover:bg-brand-ink-2" : "bg-fill text-ink-2 hover:bg-fill-2",
                              )}
                            >
                              {o.label || o.code || `#${o.id}`}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </fieldset>
        </Drawer>
      )}

      {deletingUser && deletingRef && (
        <DeleteStaffAccountModal
          account={deletingRef}
          name={deletingUser.full_name}
          onClose={() => setDeletingUser(null)}
          onDeleted={() => {
            setUsers((prev) => prev.filter((u) => u.id !== deletingUser.id));
            setDeletingUser(null);
            toast.success("Account deleted");
          }}
        />
      )}
      {revealUser && (
        <Modal title={`Password for ${revealUser.username}`} onClose={() => setRevealUser(null)} width={400}>
          {revealing && <p className="text-[13px] text-ink-3">Revealing…</p>}
          {revealError && <p className="text-[13px] text-bad">{revealError}</p>}
          {revealedPassword && (
            <div className="flex items-center gap-2">
              <code className="min-w-0 flex-1 break-all rounded-lg bg-sunken px-3 py-2 font-mono text-[13px] text-ink">{revealedPassword}</code>
              <IconButton
                icon={revealCopied ? Check : Copy}
                label={revealCopied ? "Copied" : "Copy password"}
                onClick={async () => {
                  await navigator.clipboard.writeText(revealedPassword);
                  setRevealCopied(true);
                  setTimeout(() => setRevealCopied(false), 1500);
                }}
              />
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}
