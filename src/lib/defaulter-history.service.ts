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

export type HistorySource = "snapshot" | "live";

export type SnapshotDates = {
  dates: { date: string; row_count: number; source: string }[];
  first: string | null;
  last: string | null;
  today: string;
  /** false until the history tables exist on this server. */
  set_up?: boolean;
};

export type DefaulterAsOf = {
  date: string;
  source: HistorySource;
  items: DefaulterHistoryRow[];
  pagination: { page: number; limit: number; total: number; pages: number; hasNext: boolean; hasPrev: boolean };
  totals: { students: number; arrears_outstanding: number; lps: number };
};

export type DefaulterComparison = {
  from: string;
  to: string;
  from_source: HistorySource;
  to_source: HistorySource;
  became: DefaulterChange[];
  cleared: DefaulterChange[];
  changed: DefaulterChange[];
  totals: { became: number; cleared: number; changed: number; net_arrears_change: number };
};

type Params = Record<string, string | number | undefined>;

export const defaulterHistoryService = {
  async snapshotDates(): Promise<SnapshotDates> {
    const { data } = await api.get("/v1/financial-reports/defaulters/snapshot-dates");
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
