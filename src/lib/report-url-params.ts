/**
 * TAFSD-674: every Financial Reports filter lives in the URL (webapp Rule 1),
 * so a filtered view can be shared, reloaded, and set in one click by a quick
 * report. This file is the one codec for that: pure functions, no React, so
 * `npm run test:unit` can test it directly.
 *
 * A page declares a schema (param name → kind). Values decode from the query
 * string and encode back to it. Empty arrays and default values are left out
 * of the URL: empty means "all", never "none".
 */

export type ParamSpec =
  | { kind: "ids"; alias?: string }
  /** `default` is used when the param is absent; an explicit empty list is written as `all`. */
  | { kind: "list"; allowed?: readonly string[]; alias?: string; default?: readonly string[] }
  | { kind: "text"; default?: string; allowed?: readonly string[]; alias?: string }
  | { kind: "flag"; default?: boolean; alias?: string };

export type Schema = Record<string, ParamSpec>;

type ValueOf<P extends ParamSpec> = P extends { kind: "ids" }
  ? number[]
  : P extends { kind: "list" }
    ? string[]
    : P extends { kind: "flag" }
      ? boolean
      : string;

export type ValuesOf<S extends Schema> = { [K in keyof S]: ValueOf<S[K]> };

function readRaw(params: URLSearchParams, key: string, spec: ParamSpec): string | null {
  const direct = params.getAll(key);
  if (direct.length) return direct.join(",");
  if (spec.alias) {
    const aliased = params.getAll(spec.alias);
    if (aliased.length) return aliased.join(",");
  }
  return null;
}

function splitList(raw: string | null): string[] {
  return (raw ?? "")
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
}

function unique<T>(values: T[]): T[] {
  return Array.from(new Set(values));
}

/** A list param explicitly cleared when its default is not empty. */
const ALL_TOKEN = "all";

function sameList(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && [...a].sort().join(",") === [...b].sort().join(",");
}

export function defaultValue(spec: ParamSpec): number[] | string[] | boolean | string {
  switch (spec.kind) {
    case "ids":
      return [];
    case "list":
      return [...(spec.default ?? [])];
    case "flag":
      return spec.default ?? false;
    case "text":
      return spec.default ?? "";
  }
}

export function defaultsOf<S extends Schema>(schema: S): ValuesOf<S> {
  const out: Record<string, unknown> = {};
  for (const [key, spec] of Object.entries(schema)) out[key] = defaultValue(spec);
  return out as ValuesOf<S>;
}

export function decodeParams<S extends Schema>(
  schema: S,
  query: URLSearchParams | string,
): ValuesOf<S> {
  const params = typeof query === "string" ? new URLSearchParams(query) : query;
  const out: Record<string, unknown> = {};
  for (const [key, spec] of Object.entries(schema)) {
    const raw = readRaw(params, key, spec);
    switch (spec.kind) {
      case "ids":
        out[key] = unique(
          splitList(raw)
            .map(Number)
            .filter((n) => Number.isInteger(n) && n > 0),
        );
        break;
      case "list": {
        if (raw == null) {
          out[key] = [...(spec.default ?? [])];
          break;
        }
        if (raw.trim() === ALL_TOKEN) {
          out[key] = [];
          break;
        }
        const allowed = spec.allowed ? new Set<string>(spec.allowed) : null;
        out[key] = unique(splitList(raw).filter((v) => !allowed || allowed.has(v)));
        break;
      }
      case "flag":
        out[key] = raw == null ? (spec.default ?? false) : raw === "1" || raw === "true";
        break;
      case "text": {
        const value = (raw ?? "").trim();
        const ok = value !== "" && (!spec.allowed || spec.allowed.includes(value));
        out[key] = ok ? value : (spec.default ?? "");
        break;
      }
    }
  }
  return out as ValuesOf<S>;
}

// Retired URL fields on the financial tabs. Defaulters still declares its own
// versions. Leave unrelated query parameters and aliases intact on old links.
export function cleanReportQuery(schema: Schema, query: string): string {
  const params = new URLSearchParams(query);
  for (const key of ["min", "max", "severity", "arrear_month", "last_billed",
    "defaulter_min_months", "defaulter_max_months", "defaulter_severity",
    "defaulter_arrear_month", "defaulter_last_billed_month"]) {
    if (!(key in schema)) params.delete(key);
  }
  return params.toString();
}

/** Schema order, defaults and empties left out. */
export function encodeParams<S extends Schema>(
  schema: S,
  values: Partial<ValuesOf<S>>,
): string {
  const params = new URLSearchParams();
  for (const [key, spec] of Object.entries(schema)) {
    const value = (values as Record<string, unknown>)[key];
    if (value === undefined) continue;
    switch (spec.kind) {
      case "ids": {
        const list = (value as number[]) ?? [];
        if (list.length) params.set(key, list.join(","));
        break;
      }
      case "list": {
        const list = (value as string[]) ?? [];
        const fallback = spec.default ?? [];
        if (sameList(list, fallback)) break;
        params.set(key, list.length ? list.join(",") : ALL_TOKEN);
        break;
      }
      case "flag": {
        const flag = Boolean(value);
        if (flag !== (spec.default ?? false)) params.set(key, flag ? "1" : "0");
        break;
      }
      case "text": {
        const text = String(value ?? "");
        if (text !== "" && text !== (spec.default ?? "")) params.set(key, text);
        break;
      }
    }
  }
  return params.toString();
}

/** True when `values` differ from the schema defaults on any of `keys`. */
export function anySet<S extends Schema>(
  schema: S,
  values: ValuesOf<S>,
  keys: ReadonlyArray<keyof S>,
): boolean {
  return keys.some((key) => {
    const value = values[key] as unknown;
    const fallback = defaultValue(schema[key]);
    if (Array.isArray(value)) return !sameList(value.map(String), (fallback as Array<string | number>).map(String));
    return value !== fallback;
  });
}

// ---------------------------------------------------------------------------
// Who: the student filters every tab shares.

export const STUDENT_STATUS_IDS = [
  "QUICK_ADMISSION",
  "ENROLLED",
  "SOFT_ADMISSION",
  "EXPELLED",
  "GRADUATED",
  "LEFT",
] as const;

export const YES_NO_IDS = ["yes", "no"] as const;

export const STUDENT_FILTER_SCHEMA = {
  campus: { kind: "ids" },
  class: { kind: "ids" },
  section: { kind: "ids" },
  student_status: { kind: "list", allowed: STUDENT_STATUS_IDS },
  segment: { kind: "ids" },
  endowment: { kind: "list", allowed: YES_NO_IDS },
  complementary: { kind: "list", allowed: YES_NO_IDS },
  grad_class: { kind: "ids" },
  grad_year: { kind: "list" },
} as const satisfies Schema;

export type StudentFilterValues = ValuesOf<typeof STUDENT_FILTER_SCHEMA>;

/** The rarely used ones, shown under "More". */
export const MORE_FILTER_KEYS = [
  "segment",
  "endowment",
  "complementary",
  "grad_class",
  "grad_year",
] as const;

function joinIds(values: Array<string | number>): string | undefined {
  return values.length ? values.join(",") : undefined;
}

/**
 * A Yes/No filter is a two-option multi-select: neither or both ticked is
 * "all", so only a single tick reaches the API.
 */
export function yesNoParam(values: readonly string[]): "true" | "false" | undefined {
  const yes = values.includes("yes");
  const no = values.includes("no");
  if (yes === no) return undefined;
  return yes ? "true" : "false";
}

/** The query params every financial-reports endpoint takes for "who". */
export function studentFilterParams(v: StudentFilterValues): Record<string, string | undefined> {
  return {
    campus_id: joinIds(v.campus),
    class_id: joinIds(v.class),
    section_id: joinIds(v.section),
    segment_id: joinIds(v.segment),
    student_status: joinIds(v.student_status),
    is_fee_endowment: yesNoParam(v.endowment),
    is_complementary: yesNoParam(v.complementary),
    graduated_from_class_id: joinIds(v.grad_class),
    graduated_year_range: joinIds(v.grad_year),
  };
}

// ---------------------------------------------------------------------------
// Dates for quick reports. Pakistan time, since that is the school's day.

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

/** Today as YYYY-MM-DD in Asia/Karachi. */
export function todayPk(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" }).format(now);
}

/** First and last day of the month `offset` months from `today` (YYYY-MM-DD). */
export function monthRange(today: string, offset = 0): { from: string; to: string } {
  const [y, m] = today.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1 + offset, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0));
  const fmt = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  return { from: fmt(first), to: fmt(last) };
}

/** 1st to 15th of this month. */
export function firstHalfOfMonth(today: string): { from: string; to: string } {
  const { from } = monthRange(today);
  return { from, to: `${from.slice(0, 8)}15` };
}

/** 1 August of the current school year to today (the year starts in August). */
export function schoolYearSoFar(today: string): { from: string; to: string } {
  const [y, m] = today.split("-").map(Number);
  const startYear = m >= 8 ? y : y - 1;
  return { from: `${startYear}-08-01`, to: today };
}
