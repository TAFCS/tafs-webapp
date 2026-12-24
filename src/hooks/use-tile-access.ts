"use client";

import { MANAGE_ASSIGNMENTS_KEY } from "@/lib/exam-access";
import { useMemo } from "react";
import { useAppSelector } from "@/store/hooks";
import {
    EMPTY_USER_SCOPE,
    type UserScope,
} from "@/store/slices/authSlice";

/** Global address of a sub-permission, matching the backend's actionKey(). */
export function actionKey(tileId: string, actionId: string): string {
    return `${tileId}#${actionId}`;
}

/**
 * `tileId#*` in the session's actions means "every action of this tile".
 *
 * The backend compacts the claim that way (compactActionKeys in
 * tiles.manifest.ts) because the JWT rides in a 4KB cookie and spelling out
 * every action of every tile overflowed it. Sessions issued before that
 * carry the expanded list and match on the plain key, so both shapes work.
 */
export const ALL_ACTIONS_WILDCARD = "*";

/**
 * Gates UI against the sub-permissions of a single tile.
 *
 *   const emp = useTileAccess("hr.employee_directory");
 *   if (!emp.can("schedule_pay.view")) return null;
 *   <button disabled={!emp.can("delete")}>Delete</button>
 *
 * This hides and disables; it is NOT the enforcement boundary. The API is,
 * via @RequireAction on the route. Never rely on this alone.
 */
export function useTileAccess(tileId: string) {
    const user = useAppSelector((s) => s.auth.user);

    return useMemo(() => {
        const isSuperAdmin = user?.role === "SUPER_ADMIN";
        const held = new Set(user?.effectiveActions ?? []);

        const holdsWholeTile = held.has(actionKey(tileId, ALL_ACTIONS_WILDCARD));
        const can = (actionId: string) =>
            isSuperAdmin || held.has(actionKey(tileId, actionId)) ||
            (holdsWholeTile && actionKey(tileId, actionId) !== MANAGE_ASSIGNMENTS_KEY);

        return {
            can,
            canAny: (...actionIds: string[]) => actionIds.some(can),
            canAll: (...actionIds: string[]) => actionIds.every(can),
            /** True when the tile itself is reachable at all. */
            hasTile:
                isSuperAdmin || (user?.effectiveTileIds ?? []).includes(tileId),
            isSuperAdmin,
            /**
             * True when the session predates sub-permissions. Callers that must
             * not fail open can use this to force a refresh instead of showing
             * an empty page.
             */
            sessionPredatesActions: user != null && user.effectiveActions === undefined,
        };
    }, [user, tileId]);
}

/**
 * The current user's universal data scope.
 *
 * An empty array on a dimension means UNRESTRICTED, so `isRestricted` is the
 * predicate you usually want, not `length > 0` on its own.
 */
export type ScopeDimensionField =
    | "campuses"
    | "segments"
    | "classes"
    | "sections"
    | "departments"
    | "staffCategories";

export function useUserScope() {
    const user = useAppSelector((s) => s.auth.user);

    return useMemo(() => {
        const isSuperAdmin = user?.role === "SUPER_ADMIN";
        // Scope is the only thing that decides access; `user.campusId` is the
        // person's home campus (payroll, staff app). The one exception mirrors
        // the backend's effectiveScopeOf: a session stored before scope shipped
        // has no `scope`, and its legacy fields are the scope it was issued with.
        const scope: UserScope = isSuperAdmin || !user
            ? EMPTY_USER_SCOPE
            : user.scope ?? {
                  ...EMPTY_USER_SCOPE,
                  campuses: user.campusId != null ? [user.campusId] : [],
                  classes: user.allowedClassIds ?? [],
              };

        // No user yet means scope is UNKNOWN, not unrestricted: every dimension
        // reads as restricted to nothing, so pickers offer no options instead of
        // every option. Failing open here is what used to flash all data first.
        const isRestricted = (dim: ScopeDimensionField) => !user || (scope[dim]?.length ?? 0) > 0;

        const allows = (dim: ScopeDimensionField, id: number | null | undefined) => {
            if (!isRestricted(dim)) return true;
            if (id == null) return false;
            return scope[dim]?.includes(id) ?? false;
        };

        /** Narrows a picker's options to what the user may actually choose. */
        const filterOptions = <T,>(
            dim: ScopeDimensionField,
            options: T[],
            getId: (option: T) => number,
        ): T[] => (isRestricted(dim) ? options.filter((o) => allows(dim, getId(o))) : options);

        /**
         * The ids to actually send to the API for a scope-restricted dimension.
         *
         * When the user has explicitly picked some ids, return those (they can
         * narrow within scope but not widen beyond it — filterOptions already
         * ensures the picker only offers in-scope options).
         *
         * When nothing is selected (empty = "show all") and the dimension IS
         * restricted, return the full scope as a floor so the backend never
         * receives an unrestricted request from a scoped user.
         *
         * For unrestricted dimensions this is a passthrough.
         */
        const effectiveFilterIds = (dim: ScopeDimensionField, selected: number[]): number[] => {
            if (!isRestricted(dim)) return selected;
            return selected.length > 0 ? selected : [...(scope[dim] ?? [])];
        };

        return { scope, isSuperAdmin, isRestricted, allows, filterOptions, effectiveFilterIds };
    }, [user]);
}

/**
 * The one campus the user's scope allows, or null when they may choose. Use
 * wherever a page locks or defaults a campus picker — never `user.campusId`,
 * which is the person's home campus, not their access.
 */
export function useLockedCampusId(): number | null {
    const { scope } = useUserScope();
    return scope.campuses.length === 1 ? scope.campuses[0] : null;
}

/** Class ids the user's scope restricts them to; empty means unrestricted. */
export function useScopedClassIds(): number[] {
    return useUserScope().scope.classes;
}
