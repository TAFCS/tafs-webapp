"use client";

import { useMemo } from "react";
import { useTileAccess, useUserScope } from "./use-tile-access";

export const EXAMS_TILE = "school-setup.exams";

/**
 * TAFSD-762: sub-permissions of Exams, for hiding and disabling UI. `view`
 * comes with the tile; runs.manage and runs.publish are granted per person.
 * Not the boundary: the API checks @RequireAction on every route.
 */
export function useExamsAccess() {
    const tile = useTileAccess(EXAMS_TILE);
    const { isRestricted } = useUserScope();
    const partialClass = isRestricted("campuses") || isRestricted("sections");
    return useMemo(() => {
        const can = (actionId: string) => {
            if (partialClass && (actionId === "runs.manage" || actionId === "runs.publish")) return false;
            return tile.can(actionId);
        };
        return { can, partialClass, hasTile: tile.hasTile, isSuperAdmin: tile.isSuperAdmin };
    }, [tile, partialClass]);
}
