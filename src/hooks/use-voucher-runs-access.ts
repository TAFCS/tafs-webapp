"use client";

import { useMemo } from "react";
import { useTileAccess } from "./use-tile-access";

export const VOUCHER_RUNS_TILE = "finance.voucher_runs";

/**
 * TAFSD-729: sub-permissions of Voucher Runs, for hiding and disabling UI.
 * `view` comes with the tile; `manage` (open, leave out, close, retry) is granted
 * per person. Not the boundary: the API checks @RequireAction on every route.
 */
export function useVoucherRunsAccess() {
    const tile = useTileAccess(VOUCHER_RUNS_TILE);
    return useMemo(() => {
        const staleSession = tile.hasTile && !tile.can("view");
        const can = (actionId: string) => staleSession || tile.can(actionId);
        return { can, hasTile: tile.hasTile, isSuperAdmin: tile.isSuperAdmin };
    }, [tile]);
}
