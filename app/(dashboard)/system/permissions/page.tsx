"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import { ChevronDown, Lock, Plus, ShieldCheck, Smartphone, Trash2 } from "lucide-react";
import api from "@/lib/api";
import { toast } from "react-hot-toast";
import { Button, Checkbox, cx, EmptyState, Field, IconButton, inputCls, Modal, PageHeader, Panel, pillCls, SearchPill, StatusPill } from "@/components/ui";
import { useAccessCatalog } from "@/hooks/use-access-catalog";
import { useAccessPacksAccess } from "@/hooks/use-access-packs-access";
import { useBackGuard } from "@/hooks/use-back-guard";
import { usePeopleAccess } from "@/hooks/use-people-access";
import { grantableCatalogModules, tileLabelInModule } from "@/lib/nav-config";
import { extractApiErrorMessage } from "@/lib/section-allocation";
import { useAppSelector } from "@/store/hooks";

type StaffRole = "SUPER_ADMIN" | "CAMPUS_ADMIN" | "PRINCIPAL" | "FINANCE_CLERK" | "RECEPTIONIST" | "TEACHER" | "STAFF_EDITOR" | "GENERAL_RESPONDENT" | "EMPLOYEE";

interface AccessPack {
  id: string;
  name: string;
  description: string | null;
  is_system: boolean;
  tiles: { tile_id: string }[];
  /** Sub-permissions the pack confers beyond each tile's default action. */
  tileActions?: { tileId: string; actionId: string }[];
}

interface PermissionEntry {
  id: number;
  key: string;
  module: string;
  description: string;
}

const ROLE_LABELS: Record<StaffRole, string> = {
  SUPER_ADMIN: "Super Admin",
  CAMPUS_ADMIN: "Campus Admin",
  PRINCIPAL: "Principal",
  FINANCE_CLERK: "Finance Clerk",
  RECEPTIONIST: "Receptionist",
  TEACHER: "Teacher",
  STAFF_EDITOR: "Staff Editor",
  GENERAL_RESPONDENT: "General Respondent",
  EMPLOYEE: "Employee",
};

const NO_MANAGE = "You do not have permission to manage access packs";
const confirmLeave = () => window.confirm("Discard unsaved changes to this pack?");
const sameSet = (a: Set<string>, b: Set<string>) => a.size === b.size && [...a].every((v) => b.has(v));

export default function AccessPacksPage() {
  const caller = useAppSelector((s) => s.auth.user);
  // `manage` lets someone change packs, but only with tiles and sub-permissions
  // they hold themselves, and never a pack assigned to them (the API says so).
  const { canManage: canManagePacks } = useAccessPacksAccess();
  const peopleAccess = usePeopleAccess();
  const { catalog } = useAccessCatalog();

  const [packs, setPacks] = useState<AccessPack[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [draftName, setDraftName] = useState("");
  const [draftDescription, setDraftDescription] = useState("");
  const [draftTileIds, setDraftTileIds] = useState<Set<string>>(new Set());
  /** `tileId#actionId` for each non-default sub-permission the pack confers. */
  const [draftActionKeys, setDraftActionKeys] = useState<Set<string>>(new Set());
  const [creating, setCreating] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);

  const loadPacks = useCallback(async () => {
    try {
      const { data } = await api.get("/v1/access/packs");
      setPacks(data.data || []);
    } catch (error) {
      toast.error(extractApiErrorMessage(error, "Failed to load access packs"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadPacks(); }, [loadPacks]);

  // Packs carry Staff App tabs only; web tiles are granted per person in
  // People & Access (TAFSD-374), so only the Staff App section is offered.
  const catalogModules = useMemo(
    () => grantableCatalogModules(catalog)
      .map((m) => ({ ...m, tiles: m.tiles.filter((t) => t.surface === "staff_app") }))
      .filter((m) => m.tiles.length > 0),
    [catalog],
  );
  const appTileIds = useMemo(() => new Set(catalogModules.flatMap((m) => m.tiles.map((t) => t.id))), [catalogModules]);
  const catalogReady = appTileIds.size > 0;

  /**
   * What a pack really gives. Web tiles left in an old pack give nothing, so
   * they are neither counted nor ticked, and the next save clears them out.
   */
  const usable = (pack: AccessPack) => ({
    tiles: new Set(pack.tiles.map((t) => t.tile_id).filter((id) => appTileIds.has(id))),
    actions: new Set((pack.tileActions ?? []).filter((a) => appTileIds.has(a.tileId)).map((a) => `${a.tileId}#${a.actionId}`)),
  });

  const selected = packs.find((p) => p.id === selectedId) ?? null;
  const editing = creating || selected != null;

  useEffect(() => {
    if (!selected) return;
    const has = usable(selected);
    setDraftName(selected.name);
    setDraftDescription(selected.description ?? "");
    setDraftTileIds(has.tiles);
    setDraftActionKeys(has.actions);
    // Reload the draft when another pack is opened or the tiles arrive, not on every list refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId, catalogReady]);

  const dirty = (() => {
    if (saving || !canManagePacks || !editing) return false;
    if (creating) return !!draftName.trim() || !!draftDescription.trim() || draftTileIds.size > 0;
    if (!selected || !catalogReady) return false;
    const has = usable(selected);
    return draftName.trim() !== selected.name || draftDescription.trim() !== (selected.description ?? "")
      || !sameSet(draftTileIds, has.tiles) || !sameSet(draftActionKeys, has.actions);
  })();
  useBackGuard(dirty ? confirmLeave : null);

  const openPack = (id: string) => {
    if (id === selectedId && !creating) return;
    if (dirty && !confirmLeave()) return;
    setCreating(false);
    setSelectedId(id);
  };

  const startCreate = () => {
    if (dirty && !confirmLeave()) return;
    setSelectedId(null);
    setCreating(true);
    setDraftName("");
    setDraftDescription("");
    setDraftTileIds(new Set());
    setDraftActionKeys(new Set());
  };

  const savePack = async () => {
    if (!draftName.trim()) {
      toast.error("Name is required");
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: draftName.trim(),
        // Sent even when empty: leaving it out would keep the old description.
        description: draftDescription.trim(),
        tileIds: [...draftTileIds],
        // Only for tiles still in the pack: an action on a tile the pack does
        // not carry would resolve to nothing anyway.
        tileActions: [...draftActionKeys]
          .map((key) => {
            const [tileId, actionId] = key.split("#");
            return { tileId, actionId };
          })
          .filter((a) => draftTileIds.has(a.tileId)),
      };
      if (creating || !selected) {
        const { data } = await api.post("/v1/access/packs", payload);
        toast.success("Pack created");
        await loadPacks();
        setCreating(false);
        setSelectedId(data.data.id);
      } else {
        await api.put(`/v1/access/packs/${selected.id}`, payload);
        toast.success("Pack saved");
        await loadPacks();
      }
    } catch (error) {
      toast.error(extractApiErrorMessage(error, "Failed to save pack"));
    } finally {
      setSaving(false);
    }
  };

  const deletePack = async () => {
    if (!selected || selected.is_system) return;
    setDeleting(true);
    try {
      await api.delete(`/v1/access/packs/${selected.id}`);
      toast.success("Pack deleted");
      setConfirmDelete(false);
      setSelectedId(null);
      await loadPacks();
    } catch (error) {
      toast.error(extractApiErrorMessage(error, "Failed to delete pack"));
    } finally {
      setDeleting(false);
    }
  };

  const flip = (set: React.Dispatch<React.SetStateAction<Set<string>>>, id: string) =>
    set((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const term = searchTerm.trim().toLowerCase();
  const filteredModules = catalogModules
    .map((m) => ({ ...m, tiles: m.tiles.filter((t) => t.label.toLowerCase().includes(term) || t.id.toLowerCase().includes(term)) }))
    .filter((m) => m.tiles.length > 0);

  return (
    <div className="space-y-6 pb-10">
      <PageHeader
        title="Access Packs"
        subtitle="Bundle TAFSync tiles and assign them on top of a person's role."
        actions={
          <Button variant="cta" onClick={startCreate} disabled={!canManagePacks} title={canManagePacks ? undefined : NO_MANAGE}>
            <Plus className="h-4 w-4" aria-hidden /> New pack
          </Button>
        }
      />

      <div className="grid items-start gap-4 lg:grid-cols-[280px_minmax(0,1fr)]">
        <Panel className="p-1.5">
          {loading ? (
            <p className="px-3 py-2.5 text-[13px] text-ink-3" role="status">Loading packs…</p>
          ) : packs.length === 0 ? (
            <p className="px-3 py-2.5 text-[13px] text-ink-3">No packs yet.</p>
          ) : packs.map((p) => {
            const on = selectedId === p.id && !creating;
            return (
              <button
                key={p.id}
                type="button"
                aria-pressed={on}
                onClick={() => openPack(p.id)}
                className={cx("block w-full rounded-lg px-3 py-2 text-left transition-colors duration-100", on ? "bg-brand-tint" : "hover:bg-sunken")}
              >
                <span className="flex items-center justify-between gap-2 text-[13px] font-semibold text-ink">
                  <span className="truncate">{p.name}</span>
                  {p.is_system && <Lock className="h-3.5 w-3.5 shrink-0 text-ink-3" aria-label="System pack" />}
                </span>
                <span className="block text-[12px] tabular-nums text-ink-3">
                  {catalogReady ? `${usable(p).tiles.size} tiles` : "…"}{p.is_system ? " · system" : ""}
                </span>
              </button>
            );
          })}
        </Panel>

        <Panel className="min-w-0 p-4 sm:p-5">
          {!editing ? (
            <EmptyState icon={ShieldCheck} title="Select a pack or create a new one." />
          ) : (
            <fieldset disabled={!canManagePacks || saving} className="min-w-0 space-y-5">
              {!canManagePacks && <StatusPill icon={Lock}>Read-only. You do not have permission to change access packs.</StatusPill>}
              <div className="flex flex-wrap items-end gap-3">
                <div className="w-full sm:w-56">
                  <Field label="Pack name" htmlFor="pack-name">
                    <input id="pack-name" maxLength={100} value={draftName} onChange={(e) => setDraftName(e.target.value)} className={inputCls} />
                  </Field>
                </div>
                <div className="min-w-0 flex-1 basis-60">
                  <Field label="Description" htmlFor="pack-description">
                    <input id="pack-description" maxLength={255} value={draftDescription} onChange={(e) => setDraftDescription(e.target.value)} className={inputCls} />
                  </Field>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant="primary"
                    onClick={savePack}
                    disabled={saving || !canManagePacks || !catalogReady}
                    title={!canManagePacks ? NO_MANAGE : !catalogReady ? "The tiles are still loading" : undefined}
                  >
                    {saving ? "Saving…" : "Save"}
                  </Button>
                  {selected && !selected.is_system && (
                    <IconButton icon={Trash2} label="Delete pack" onClick={() => setConfirmDelete(true)} disabled={!canManagePacks} title={canManagePacks ? "Delete pack" : NO_MANAGE} />
                  )}
                </div>
              </div>

              <SearchPill label="Filter tiles" placeholder="Filter tiles…" value={searchTerm} onChange={setSearchTerm} />

              {!catalogReady && <p className="text-[13px] text-ink-3" role="status">Loading tiles…</p>}
              {catalogReady && filteredModules.length === 0 && <p className="text-[13px] text-ink-3">No tiles match “{searchTerm.trim()}”.</p>}
              {filteredModules.map((mod) => (
                <div key={mod.id}>
                  <p className="mb-2 flex flex-wrap items-center gap-1.5 text-[13px] font-semibold text-ink">
                    <Smartphone className="h-4 w-4 text-ink-3" aria-hidden /> TAFS Staff App
                    <span className="font-normal text-ink-3">mobile tabs, not web pages</span>
                  </p>
                  <ul className="divide-y divide-line rounded-xl border border-line">
                    {mod.tiles.map((tile) => {
                      const on = draftTileIds.has(tile.id);
                      const blocked = !on && !peopleAccess.canGiveTile(tile.id);
                      // The default action comes with the tile; the rest are opt-in per pack.
                      const extraActions = (tile.actions ?? []).filter((a) => !a.default);
                      return (
                        <li key={tile.id}>
                          <label
                            title={blocked ? "You can only add tiles you hold yourself" : undefined}
                            className={cx("flex items-start gap-3 px-3 py-2.5", blocked || !canManagePacks ? "cursor-not-allowed" : "cursor-pointer hover:bg-sunken", blocked && "opacity-50")}
                          >
                            <span className="mt-0.5 flex">
                              <Checkbox checked={on} disabled={blocked} onChange={() => flip(setDraftTileIds, tile.id)} />
                            </span>
                            <span className="min-w-0">
                              <span className="block text-[13px] font-medium text-ink">{tileLabelInModule(tile, catalogModules.find((m) => m.id === mod.id)?.tiles ?? mod.tiles)}</span>
                              <span className="block text-[12px] text-ink-3">{tile.description}</span>
                            </span>
                          </label>
                          {on && extraActions.length > 0 && (
                            <div className="flex flex-wrap gap-1.5 pb-3 pl-10 pr-3">
                              {extraActions.map((a) => {
                                const actionOn = draftActionKeys.has(a.key);
                                const actionBlocked = !actionOn && !peopleAccess.canGiveAction(tile.id, a.id);
                                return (
                                  <Button
                                    key={a.key}
                                    size="sm"
                                    variant={actionOn ? "ink" : "secondary"}
                                    aria-pressed={actionOn}
                                    disabled={actionBlocked}
                                    onClick={() => flip(setDraftActionKeys, a.key)}
                                    title={actionBlocked ? "You can only add sub-permissions you hold yourself" : (a.description ?? undefined)}
                                  >
                                    {a.label}
                                  </Button>
                                );
                              })}
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </fieldset>
          )}
        </Panel>
      </div>

      {canManagePacks && (
        <Panel>
          <button
            type="button"
            aria-expanded={showAdvanced}
            onClick={() => setShowAdvanced((v) => !v)}
            className="flex w-full items-center justify-between gap-3 rounded-xl px-4 py-3 text-left text-[13px] font-semibold text-ink-2 hover:text-ink sm:px-5"
          >
            Advanced: role defaults
            <ChevronDown className={cx("h-4 w-4 text-ink-3", showAdvanced && "rotate-180")} aria-hidden />
          </button>
          {showAdvanced && <RoleDefaults callerRole={caller?.role} callerPermissions={caller?.permissions ?? []} term={term} />}
        </Panel>
      )}

      {confirmDelete && selected && (
        <Modal
          title={`Delete pack "${selected.name}"?`}
          onClose={() => { if (!deleting) setConfirmDelete(false); }}
          width={440}
          footer={
            <>
              <Button onClick={() => setConfirmDelete(false)} disabled={deleting}>Keep it</Button>
              <Button variant="danger" onClick={deletePack} disabled={deleting}>{deleting ? "Deleting…" : "Delete pack"}</Button>
            </>
          }
        >
          <p className="text-[13px] text-ink-2">Anyone who has this pack loses the tiles it gives them.</p>
        </Modal>
      )}
    </div>
  );
}

function RoleDefaults({ callerRole, callerPermissions, term }: { callerRole?: string; callerPermissions: string[]; term: string }) {
  const isSuperAdmin = callerRole === "SUPER_ADMIN";
  // Never the SUPER_ADMIN role or your own: the API refuses both for anyone
  // but a super admin (TAFSD-365).
  const roles = (Object.keys(ROLE_LABELS) as StaffRole[]).filter((r) => isSuperAdmin || (r !== "SUPER_ADMIN" && r !== callerRole));
  const [role, setRole] = useState<StaffRole>(roles.includes("FINANCE_CLERK") ? "FINANCE_CLERK" : roles[0]);
  const [permissions, setPermissions] = useState<PermissionEntry[] | null>(null);
  /** The ticks, with the role they belong to, so one role never shows another's. */
  const [held, setHeld] = useState<{ role: StaffRole; ids: Set<number> } | null>(null);
  const [failed, setFailed] = useState(false);
  const [updatingId, setUpdatingId] = useState<number | null>(null);

  useEffect(() => {
    let live = true;
    Promise.all([api.get("/v1/users/permissions/all"), api.get(`/v1/users/roles/${role}/permissions`)])
      .then(([all, mine]) => {
        if (!live) return;
        setPermissions(all.data.data || []);
        setHeld({ role, ids: new Set((mine.data.data || []).map((p: { permission_id: number }) => p.permission_id)) });
        setFailed(false);
      })
      .catch((error) => {
        if (!live) return;
        setFailed(true);
        toast.error(extractApiErrorMessage(error, "Could not load the role defaults"));
      });
    return () => { live = false; };
  }, [role]);

  const ids = held?.role === role ? held.ids : null;
  const groups = useMemo(() => {
    const out: Record<string, PermissionEntry[]> = {};
    for (const p of permissions ?? []) {
      if (p.key.toLowerCase().includes(term) || p.module.toLowerCase().includes(term)) (out[p.module] ??= []).push(p);
    }
    return Object.entries(out);
  }, [permissions, term]);

  const toggle = async (perm: PermissionEntry, granted: boolean) => {
    setUpdatingId(perm.id);
    try {
      await api.post("/v1/users/roles/permissions", { role, permission_id: perm.id, granted });
      setHeld((prev) => {
        if (prev?.role !== role) return prev;
        const next = new Set(prev.ids);
        if (granted) next.add(perm.id);
        else next.delete(perm.id);
        return { role, ids: next };
      });
    } catch (error) {
      toast.error(extractApiErrorMessage(error, "Failed to update role default"));
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="space-y-4 border-t border-line p-4 sm:p-5">
      <p className="text-[13px] text-ink-2">Legacy capability matrix. Prefer access packs for new grants.</p>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Role">
        {roles.map((r) => (
          <button key={r} type="button" aria-pressed={role === r} disabled={updatingId != null} onClick={() => setRole(r)} className={pillCls(role === r)}>
            {ROLE_LABELS[r]}
          </button>
        ))}
      </div>
      {!ids ? (
        <p className="text-[13px] text-ink-3" role="status">{failed ? "Could not load this role. Refresh the page to try again." : "Loading role defaults…"}</p>
      ) : groups.length === 0 ? (
        <p className="text-[13px] text-ink-3">No permissions match the tile filter.</p>
      ) : groups.map(([module, perms]) => (
        <div key={module}>
          <p className="mb-1.5 text-[12px] font-medium text-ink-3">{module}</p>
          <ul className="divide-y divide-line rounded-xl border border-line">
            {perms.map((perm) => {
              const on = ids.has(perm.id);
              // You can only add a capability you hold yourself.
              const blocked = !isSuperAdmin && !on && !callerPermissions.includes(perm.key);
              return (
                <li key={perm.id}>
                  <label
                    title={blocked ? "You can only add permissions you hold yourself" : undefined}
                    className={cx("flex items-center justify-between gap-4 px-3 py-2", blocked ? "cursor-not-allowed opacity-50" : "cursor-pointer hover:bg-sunken")}
                  >
                    <span className="min-w-0">
                      <span className="block break-words text-[13px] font-medium text-ink">{perm.key}</span>
                      <span className="block text-[12px] text-ink-3">{perm.description}</span>
                    </span>
                    <Checkbox checked={on} disabled={blocked || updatingId != null} onChange={(v) => toggle(perm, v)} />
                  </label>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}
