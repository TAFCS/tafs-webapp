"use client";

import { useCallback, useEffect, useMemo, useRef } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  cleanReportQuery,
  decodeParams,
  defaultsOf,
  encodeParams,
  type Schema,
  type ValuesOf,
} from "@/lib/report-url-params";

/**
 * TAFSD-674: a report page's filters, read from and written to the URL. The
 * URL is the only copy, so a quick report (which just swaps the query string)
 * and a shared link both land on exactly the same filters.
 *
 * `set` merges a patch into the current values; `replaceAll` resets every
 * value to its default first, which is what a quick report does.
 */
export function useReportUrlState<S extends Schema>(schema: S) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const raw = searchParams.toString();
  const qs = useMemo(() => cleanReportQuery(schema, raw), [schema, raw]);

  // Several setters can run in one tick (e.g. clearing classes then sections);
  // each must build on the previous one, not on the not-yet-updated URL.
  const latest = useRef(qs);
  useEffect(() => {
    latest.current = qs;
  }, [qs]);

  // The schema is a module constant; decode once per query string.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const values = useMemo(() => decodeParams(schema, qs), [qs]);

  const navigate = useCallback(
    (next: string) => {
      latest.current = next;
      router.replace(next ? `${pathname}?${next}` : pathname, { scroll: false });
    },
    [pathname, router],
  );

  useEffect(() => {
    if (raw !== qs) navigate(qs);
  }, [raw, qs, navigate]);

  const set = useCallback(
    (patch: Partial<ValuesOf<S>>) => {
      const current = decodeParams(schema, latest.current);
      const next = encodeParams(schema, { ...current, ...patch });
      if (next !== latest.current) navigate(next);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [navigate],
  );

  const replaceAll = useCallback(
    (patch: Partial<ValuesOf<S>>) => {
      navigate(encodeParams(schema, { ...defaultsOf(schema), ...patch }));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [navigate],
  );

  return { values, set, replaceAll, qs };
}

export type ReportUrlState<S extends Schema> = ReturnType<typeof useReportUrlState<S>>;
