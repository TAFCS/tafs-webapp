"use client";

import { useMemo } from "react";
import { useTileAccess } from "./use-tile-access";

export const EXAMS_TILE = "school-setup.exams";

/**
 * TAFSD-762: sub-permissions of Exams, for hiding and disabling UI. `view`
 * comes with the tile; runs.manage and runs.publish are granted per person.
 * Not the boundary: the API checks @RequireAction on every route.
 */
export function useExamsAccess() {
    const tile = useTileAccess(EXAMS_TILE);
    return useMemo(() => {
        const staleSession = tile.hasTile && !tile.can("view");
        const can = (actionId: string) => staleSession || tile.can(actionId);
        return { can, hasTile: tile.hasTile, isSuperAdmin: tile.isSuperAdmin };
    }, [tile]);
}
