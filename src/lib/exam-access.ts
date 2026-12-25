import type { StaffUser } from "@/store/slices/authSlice";

export const EXAMS_TILE = "school-setup.exams";
export const MANAGE_ASSIGNMENTS = "marks.manageAssignments";
export const MANAGE_ASSIGNMENTS_KEY = EXAMS_TILE + "#" + MANAGE_ASSIGNMENTS;
export const SUBJECTS_TILE = "school-setup.subjects";

type Viewer = Pick<StaffUser, "role" | "effectiveTileIds" | "effectiveActions" | "examAssignments" | "scope">;

export function holdsAction(user: Viewer | null | undefined, tile: string, action: string): boolean {
    if (user?.role === "SUPER_ADMIN") return true;
    if (!user?.effectiveTileIds?.includes(tile)) return false;
    if (tile === EXAMS_TILE && action === MANAGE_ASSIGNMENTS) return !!user.effectiveActions?.includes(MANAGE_ASSIGNMENTS_KEY);
    return !!user.effectiveActions?.some((key) => key === tile + "#*" || key === tile + "#" + action);
}

export function examAccess(user: Viewer | null | undefined, partialClass: boolean) {
    const isSuperAdmin = user?.role === "SUPER_ADMIN";
    const hasTile = holdsAction(user, EXAMS_TILE, "view");
    const canManageAssignments = isSuperAdmin || (hasTile && !partialClass && !user?.scope?.campuses?.length &&
        !user?.scope?.sections?.length && holdsAction(user, EXAMS_TILE, MANAGE_ASSIGNMENTS));
    const can = (action: string) => {
        if (action === MANAGE_ASSIGNMENTS) return canManageAssignments;
        if (action === "marks.assign") return isSuperAdmin;
        if (partialClass && !isSuperAdmin && (action === "runs.manage" || action === "runs.publish")) return false;
        return hasTile && holdsAction(user, EXAMS_TILE, action);
    };
    const assignments = user?.examAssignments;
    const entryRole = (id: number, requestedRole?: string | null): "maker" | "checker" | "admin" | null => {
        if (!hasTile) return null;
        if (requestedRole != null) {
            if (requestedRole === "maker" && assignments?.maker.includes(id)) return "maker";
            if (requestedRole === "checker" && can("marks.check") && assignments?.checker.includes(id)) return "checker";
            return null;
        }
        if (!assignments) return isSuperAdmin ? "admin" : null;
        if (assignments.maker.includes(id)) return "maker";
        return can("marks.check") && assignments.checker.includes(id) ? "checker" : isSuperAdmin ? "admin" : null;
    };
    const hasMarkingWork = isSuperAdmin || !!assignments?.maker.length || (can("marks.check") && !!assignments?.checker.length);
    return {
        hasMarkingWork,
        can,
        canManageAssignments,
        entryRole,
        isSuperAdmin,
        hasTile,
        partialClass,
        canOpen(path: string) {
            const route = path.replace(/\/+$/, "");
            if (!hasTile) return false;
            if (route === "/exams/assignments") return canManageAssignments;
            if (route === "/exams/import") return can("runs.manage");
            if (route.endsWith("/results")) return can("results.view");
            if (route === "/exams/marks") {
                return canManageAssignments || hasMarkingWork;
            }
            if (route.endsWith("/marks")) {
                const match = /^\/exams\/runs\/(\d+)\/marks$/.exec(route);
                return !!match && !!entryRole(Number(match[1]));
            }
            return true;
        },
        canFillSubjects: can("runs.manage") && holdsAction(user, SUBJECTS_TILE, "trees.manage"),
        canViewSubjects: holdsAction(user, SUBJECTS_TILE, "view"),
    };
}
