"use client";

import { useMemo } from "react";
import { useTileAccess } from "./use-tile-access";

export const LEAVE_REQUESTS_TILE = "attendance.leave_requests";

/**
 * Sub-permissions of Leave Requests (/hr/leaves), for hiding and disabling UI.
 *
 * `view` covers loading and viewing leave applications and review history.
 * `approve` covers approving, rejecting, or revoking employee leave requests.
 * `mark_leave` (TAFSD-624) covers putting an employee on leave without a request.
 *
 * Same contract as other use-*-access hooks: an affordance, not the boundary.
 * Every route is guarded by @RequireAction.
 *
 * Fails open for a session that predates sub-permissions: it carries no
 * actions at all, while any session holding this tile carries at least `view`
 * (its default action), so "holds the tile but cannot view" can only be a
 * stale token. Access tokens live 90 days.
 */
export function useLeaveRequestsAccess() {
  const tile = useTileAccess(LEAVE_REQUESTS_TILE);

  return useMemo(() => {
    const staleSession = tile.hasTile && !tile.can("view");
    const can = (actionId: string) => staleSession || tile.can(actionId);
    return {
      can,
      /**
       * TAFSD-624: mark leave for an employee. Off by default and never
       * failed open for a stale session: only an explicit grant confers it.
       */
      canMarkLeave: tile.can("mark_leave"),
      canAny: (...actionIds: string[]) => actionIds.some(can),
      canAll: (...actionIds: string[]) => actionIds.every(can),
      hasTile: tile.hasTile,
      isSuperAdmin: tile.isSuperAdmin,
      staleSession,
    };
  }, [tile]);
}
