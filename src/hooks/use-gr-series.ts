"use client";

import { useEffect, useState } from "react";
import { campusesService, GrSeries } from "@/lib/campuses.service";
import { useDebounce } from "./use-debounce";

/**
 * TAFSD-672: the student G.R. series for a campus, narrowed by class and academic
 * system, from GET /v1/campuses/:id/gr-series. Replaces the old hardcoded
 * KF-A / A-N / A- rules, so a configured prefix (K-1-, a sub-campus's K-2-…)
 * reaches every G.R. input.
 *
 * `prefix` is '' while loading, on error, or with no campus: the same as a
 * digits-only series, so callers never enforce a prefix they have not been told.
 * Inputs are debounced; answers are cached per combination by the service.
 */
export function useGrSeries(
    campusId: number | null | undefined,
    classId?: number | null,
    academicSystem?: string | null,
): { series: GrSeries | null; prefix: string; loading: boolean } {
    const key = useDebounce(
        campusId ? `${campusId}|${classId || ""}|${(academicSystem ?? "").trim()}` : "",
        250,
    );
    const [result, setResult] = useState<{ key: string; series: GrSeries | null }>({ key: "", series: null });

    useEffect(() => {
        if (!key) return;
        const [campus, cls, system] = key.split("|");
        let cancelled = false;
        campusesService
            .getGrSeries(Number(campus), cls ? Number(cls) : null, system || null)
            .then((series) => { if (!cancelled) setResult({ key, series }); })
            .catch(() => { if (!cancelled) setResult({ key, series: null }); });
        return () => { cancelled = true; };
    }, [key]);

    const current = key && result.key === key ? result.series : null;
    return {
        series: current,
        prefix: current?.prefix ?? "",
        loading: !!campusId && result.key !== key,
    };
}
