"use client";

import { useMemo } from "react";
import { useAppSelector } from "@/store/hooks";
import { examAccess } from "@/lib/exam-access";
import { useUserScope } from "./use-tile-access";

export { EXAMS_TILE } from "@/lib/exam-access";

export function useExamsAccess() {
    const user = useAppSelector((s) => s.auth.user);
    const { isRestricted } = useUserScope();
    const partialClass = isRestricted("campuses") || isRestricted("sections");
    return useMemo(() => examAccess(user, partialClass), [user, partialClass]);
}
