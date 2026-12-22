"use client";

import { useMemo } from "react";
import { useTileAccess } from "./use-tile-access";

export const ADMISSION_TESTS_TILE = "student.admission_tests";

/**
 * TAFSD-733: sub-permissions of Admission Tests, for hiding and disabling UI.
 * `view` comes with the tile; the rest (book, record_results, issue_offer,
 * manage_settings, override) are granted per person. Not the boundary: the API
 * checks @RequireAction on every route.
 */
export function useAdmissionTestsAccess() {
    const tile = useTileAccess(ADMISSION_TESTS_TILE);
    return useMemo(() => {
        const staleSession = tile.hasTile && !tile.can("view");
        const can = (actionId: string) => staleSession || tile.can(actionId);
        return { can, hasTile: tile.hasTile, isSuperAdmin: tile.isSuperAdmin };
    }, [tile]);
}
