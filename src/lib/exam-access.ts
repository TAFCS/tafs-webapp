import type { StaffUser } from "@/store/slices/authSlice";

export const EXAMS_TILE = "school-setup.exams";
export const SUBJECTS_TILE = "school-setup.subjects";

type Viewer = Pick<StaffUser, "role" | "effectiveTileIds" | "effectiveActions" | "examAssignments">;

export function holdsAction(user: Viewer | null | undefined, tile: string, action: string): boolean {
    if (user?.role === "SUPER_ADMIN") return true;
    if (!user?.effectiveTileIds?.includes(tile)) return false;
    return !!user.effectiveActions?.some((key) => key === tile + "#*" || key === tile + "#" + action);
}

export function examAccess(user: Viewer | null | undefined, partialClass: boolean) {
    const isSuperAdmin = user?.role === "SUPER_ADMIN";
    const hasTile = holdsAction(user, EXAMS_TILE, "view");
    const can = (action: string) => {
        if (action === "marks.assign") return isSuperAdmin;
        if (partialClass && !isSuperAdmin && (action === "runs.manage" || action === "runs.publish")) return false;
        return hasTile && holdsAction(user, EXAMS_TILE, action);
    };
    const assignments = user?.examAssignments;
    const entryRole = (id: number): "maker" | "checker" | "admin" | null => {
        if (!hasTile) return null;
        if (!assignments) return isSuperAdmin ? "admin" : null;
        if (assignments.maker.includes(id)) return "maker";
        return can("marks.check") && assignments.checker.includes(id) ? "checker" : isSuperAdmin ? "admin" : null;
    };
    return {
        can,
        entryRole,
        isSuperAdmin,
        hasTile,
        partialClass,
        canOpen(path: string) {
            const route = path.replace(/\/+$/, "");
            if (!hasTile) return false;
            if (route === "/exams/import") return can("runs.manage");
            if (route.endsWith("/results")) return can("results.view");
            if (route === "/exams/marks") {
                return isSuperAdmin || !!assignments?.maker.length || (can("marks.check") && !!assignments?.checker.length);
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
