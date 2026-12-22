import api from "./api";

/**
 * TAFSD-675: the Defaulters list as it stood on a past day, and what changed
 * between two days. A past day reads the list saved at the end of that day
 * (defaulter_snapshots); today is worked out live with the same rules.
 */

export type DefaulterHistoryRow = {
  student_id: number;
  gr_number: string | null;
  student_name: string;
  family_id: number | null;
  campus_id: number | null;
  campus: string;
  class_id: number | null;
  class_name: string;
  section_id: number | null;
  section: string;
  segment_id: number | null;
  student_status: string | null;
  category: "ARREARS" | "EXPIRING";
  months_behind: number;
  /** "YYYY-MM", oldest first. */
  arrear_months: string[];
  arrears_outstanding: number;
  lps: number;
  severity: "EXPIRING" | "WATCH" | "DEFAULTER" | "SEVERE" | "CRITICAL";
};

export type DefaulterChange = {
  student_id: number;
  gr_number: string | null;
  student_name: string;
  campus: string;
  class_name: string;
  section: string;
  from: DefaulterHistoryRow | null;
  to: DefaulterHistoryRow | null;
  arrears_change: number;
  months_change: number;
};

/** live: worked out now; the rest are saved lists. */
export type HistorySource = "live" | "nightly" | "backup" | "manual";

/** One saved list: the defaulters exactly as they stood at `taken_at`. */
export type DefaulterSnapshot = { id: number; taken_at: string; source: Exclude<HistorySource, "live">; row_count: number };

export type SnapshotCatalog = {
  /** false until the history tables exist on this server. */
  set_up?: boolean;
  today: string;
  now: string;
  /** Oldest day first; each day's lists oldest first. */
  days: { date: string; snapshots: DefaulterSnapshot[] }[];
};

/** Which list a comparison side or an "as of" view used. */
export type ResolvedList = { snapshot_id: number | null; date: string; taken_at: string; source: HistorySource };

export type DefaulterAsOf = ResolvedList & {
  items: DefaulterHistoryRow[];
  pagination: { page: number; limit: number; total: number; pages: number; hasNext: boolean; hasPrev: boolean };
  totals: { students: number; arrears_outstanding: number; lps: number };
};

export type DefaulterComparison = {
  from: ResolvedList;
  to: ResolvedList;
  became: DefaulterChange[];
  cleared: DefaulterChange[];
  changed: DefaulterChange[];
  totals: { became: number; cleared: number; changed: number; net_arrears_change: number };
};

type Params = Record<string, string | number | undefined>;

export const defaulterHistoryService = {
  async snapshots(): Promise<SnapshotCatalog> {
    const { data } = await api.get("/v1/financial-reports/defaulters/snapshots");
    return data?.data ?? data;
  },
  async asOf(params: Params): Promise<DefaulterAsOf> {
    const { data } = await api.get("/v1/financial-reports/defaulters/as-of", { params });
    return data?.data ?? data;
  },
  async compare(params: Params): Promise<DefaulterComparison> {
    const { data } = await api.get("/v1/financial-reports/defaulters/compare", { params });
    return data?.data ?? data;
  },
};

/** The API's message for a refused request (404 "No defaulter list was saved for …"). */
export function historyErrorMessage(err: unknown, fallback: string): string {
  const message = (err as { response?: { data?: { message?: unknown } } })?.response?.data?.message;
  if (typeof message === "string" && message) return message;
  if (Array.isArray(message) && typeof message[0] === "string") return message[0];
  return fallback;
}

/** "15 Nov 2026, 4:00 PM" in Pakistan time. */
export function formatTakenAt(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const day = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Karachi", day: "numeric", month: "short", year: "numeric" }).format(d);
  const time = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Karachi", hour: "numeric", minute: "2-digit", hourCycle: "h12" }).format(d);
  return `${day}, ${time}`;
}

/** "4:00 PM" in Pakistan time. */
export function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Karachi", hour: "numeric", minute: "2-digit", hourCycle: "h12" }).format(d);
}

export const SOURCE_LABEL: Record<HistorySource, string> = {
  live: "live",
  nightly: "saved nightly",
  backup: "backup",
  manual: "saved by hand",
};

/** "As of 15 Nov 2026, 4:00 PM (backup)" / "… (live)". */
export function describeList(list: Pick<ResolvedList, "taken_at" | "source">): string {
  return `${formatTakenAt(list.taken_at)} (${SOURCE_LABEL[list.source] ?? list.source})`;
}
