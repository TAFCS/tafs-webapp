"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { IconButton, Select } from "@/components/ui";
import type { PaginationMeta } from "./report-utils";

const PAGE_SIZE_OPTIONS = [25, 50, 100, 200, 1000, 1500, 2000, 3500, 4000];

export function ReportPager({
  page,
  pageSize,
  pagination,
  onPageChange,
  onPageSizeChange,
  maxPageSize = 200,
}: {
  page: number;
  pageSize: number;
  pagination: Pick<PaginationMeta, "total" | "pages"> | null;
  onPageChange: (page: number) => void;
  /** Left out where the report has one page size. */
  onPageSizeChange?: (size: number) => void;
  /** The most rows the report's endpoint returns at once. */
  maxPageSize?: number;
}) {
  const total = pagination?.total ?? 0;
  const pages = pagination?.pages ?? 1;
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);

  return (
    <div className="px-6 py-4 border-t border-line flex flex-wrap items-center justify-between gap-3">
      <p className="text-xs text-ink-3 font-medium">
        Showing {from}–{to} of {total.toLocaleString()}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        {onPageSizeChange && (
          <>
            <span className="text-xs text-ink-2">Per page</span>
            <Select aria-label="Per page" value={String(pageSize)} onChange={(value) => onPageSizeChange(Number(value))}>
              {PAGE_SIZE_OPTIONS.filter((n) => n <= maxPageSize).map((n) => <option key={n} value={n}>{n}</option>)}
            </Select>
          </>
        )}
        <div className="flex items-center gap-1">
          <IconButton label="Previous page" icon={ChevronLeft} onClick={() => onPageChange(page - 1)} disabled={page <= 1}
            title={page <= 1 ? "First page" : "Previous page"} />
          <span className="px-2 text-xs font-semibold tabular-nums text-ink-2">{page} / {pages}</span>
          <IconButton label="Next page" icon={ChevronRight} onClick={() => onPageChange(page + 1)} disabled={page >= pages}
            title={page >= pages ? "Last page" : "Next page"} />
        </div>
      </div>
    </div>
  );
}
