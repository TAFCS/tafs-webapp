"use client";

import { useMemo } from "react";
import { useTileAccess } from "./use-tile-access";

export const SUBJECTS_TILE = "school-setup.subjects";

/**
 * TAFSD-736: sub-permissions of Subjects, for hiding and disabling UI. `view`
 * comes with the tile; catalogue.manage, trees.manage, electives.manage and
 * teachers.manage (TAFSD-782) are granted per person. Not the boundary: the API checks @RequireAction on every route.
 */
export function useSubjectsAccess() {
    const tile = useTileAccess(SUBJECTS_TILE);
    return useMemo(() => {
        const staleSession = tile.hasTile && !tile.can("view");
        const can = (actionId: string) => staleSession || tile.can(actionId);
        return { can, hasTile: tile.hasTile, isSuperAdmin: tile.isSuperAdmin };
    }, [tile]);
}
