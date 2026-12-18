// Shared primitives for the portfolio. Every one of them follows DESIGN.md:
// flat colour, 1px borders, 6/8px radius, no shadows in the page flow.
import type { ButtonHTMLAttributes, ReactNode } from "react";

export function cx(...parts: Array<string | false | null | undefined>) {
    return parts.filter(Boolean).join(" ");
}

export const money = (n: number) => `Rs ${Math.round(n).toLocaleString("en-US")}`;
export const n0 = (n: number) => Math.round(n).toLocaleString("en-US");

// ─── Type ────────────────────────────────────────────────────────────────────

export function Eyebrow({ children, onDark }: { children: ReactNode; onDark?: boolean }) {
    return (
        <p
            className={cx(
                "text-[12px] font-semibold uppercase tracking-[0.08em]",
                onDark ? "text-highlight" : "text-highlight-ink",
            )}
        >
            {children}
        </p>
    );
}

export function Code({ children }: { children: ReactNode }) {
    return <code className="rounded bg-sunken px-1 py-0.5 font-mono text-[0.9em] text-ink">{children}</code>;
}

// ─── Controls ────────────────────────────────────────────────────────────────

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
    variant?: "primary" | "secondary" | "ghost" | "danger";
    size?: "md" | "sm";
};

export function Button({ variant = "secondary", size = "md", className, ...rest }: ButtonProps) {
    return (
        <button
            type="button"
            {...rest}
            className={cx(
                "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md font-medium transition-colors duration-100",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-1",
                "disabled:cursor-not-allowed disabled:opacity-50",
                size === "md" ? "h-8 px-3 text-[13px]" : "h-7 px-2 text-[12px]",
                variant === "primary" && "bg-brand text-white hover:bg-[#1f4e81]",
                variant === "secondary" && "border border-line-strong bg-canvas text-ink hover:bg-sunken",
                variant === "ghost" && "text-ink-2 hover:bg-sunken hover:text-ink",
                variant === "danger" && "bg-bad text-white hover:bg-[#9a1e14]",
                className,
            )}
        />
    );
}

export const inputCls =
    "h-8 w-full rounded-md border border-line-strong bg-canvas px-2.5 text-[13px] text-ink placeholder:text-ink-3 " +
    "focus:outline-none focus:ring-2 focus:ring-brand focus:border-brand disabled:bg-sunken disabled:text-ink-3";

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
    return (
        <label className="block">
            <span className="mb-1 block text-[13px] font-medium text-ink">{label}</span>
            {children}
            {hint && <span className="mt-1 block text-[12px] text-ink-3">{hint}</span>}
        </label>
    );
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
    return (
        <button
            type="button"
            role="switch"
            aria-checked={checked}
            aria-label={label}
            onClick={() => onChange(!checked)}
            className={cx(
                "relative h-5 w-9 shrink-0 rounded-full transition-colors duration-100",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-1",
                checked ? "bg-brand" : "bg-line-strong",
            )}
        >
            <span
                className={cx(
                    "absolute top-0.5 h-4 w-4 rounded-full bg-white transition-[left] duration-100",
                    checked ? "left-[18px]" : "left-0.5",
                )}
            />
        </button>
    );
}

// ─── Status and data ─────────────────────────────────────────────────────────

export type Tone = "ok" | "warn" | "bad" | "info" | "muted";

export const TONE_BG: Record<Tone, string> = {
    ok: "bg-ok",
    warn: "bg-warn",
    bad: "bg-bad",
    info: "bg-brand",
    muted: "bg-line-strong",
};

export function Status({ tone, children }: { tone: Tone; children: ReactNode }) {
    return (
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[13px] text-ink-2">
            <span className={cx("h-1.5 w-1.5 rounded-full", TONE_BG[tone])} aria-hidden />
            {children}
        </span>
    );
}

export function Tag({ children, title, tone = "neutral" }: { children: ReactNode; title?: string; tone?: "neutral" | "brand" | "highlight" }) {
    return (
        <span
            title={title}
            className={cx(
                "inline-flex h-5 items-center whitespace-nowrap rounded border px-1.5 text-[11px] font-medium",
                tone === "neutral" && "border-line text-ink-2",
                tone === "brand" && "border-brand-tint bg-brand-tint text-brand",
                tone === "highlight" && "border-highlight-tint bg-highlight-tint text-highlight-ink",
            )}
        >
            {children}
        </span>
    );
}

export function Avatar({ name, size = 28, tone = "brand" }: { name: string; size?: number; tone?: "brand" | "ink" }) {
    const initials = name
        .split(/\s+/)
        .slice(0, 2)
        .map((w) => w[0])
        .join("")
        .toUpperCase();
    return (
        <span
            aria-hidden
            style={{ width: size, height: size, fontSize: Math.round(size * 0.38) }}
            className={cx(
                "inline-flex shrink-0 items-center justify-center rounded-full font-semibold",
                tone === "brand" ? "bg-brand-tint text-brand" : "bg-brand-ink text-white",
            )}
        >
            {initials}
        </span>
    );
}

/** A flat stacked bar. Segments are solid colours; no rounding between them. */
export function StackBar({ segments, height = 8 }: { segments: Array<{ value: number; tone: Tone; label: string }>; height?: number }) {
    const total = segments.reduce((s, x) => s + x.value, 0) || 1;
    return (
        <div className="flex w-full overflow-hidden rounded-sm bg-sunken" style={{ height }} role="img" aria-label={segments.map((s) => `${s.label} ${n0(s.value)}`).join(", ")}>
            {segments.map((s) =>
                s.value > 0 ? <span key={s.label} className={TONE_BG[s.tone]} style={{ width: `${(s.value / total) * 100}%` }} /> : null,
            )}
        </div>
    );
}

export function Kpi({ label, value, sub, children }: { label: string; value: string; sub?: ReactNode; children?: ReactNode }) {
    return (
        <div className="min-w-0 rounded-lg border border-line bg-canvas p-4">
            <p className="text-[12px] text-ink-3">{label}</p>
            <p className="mt-1 truncate text-[22px] font-semibold leading-7 tracking-tight text-ink tabular-nums">{value}</p>
            {sub && <p className="mt-0.5 text-[12px] text-ink-3">{sub}</p>}
            {children && <div className="mt-3">{children}</div>}
        </div>
    );
}

// ─── Table ───────────────────────────────────────────────────────────────────

export const th = "h-9 border-b border-line bg-sunken px-3 text-left text-[11px] font-medium uppercase tracking-wide text-ink-3";
export const td = "h-11 whitespace-nowrap border-b border-line px-3 text-[13px] text-ink";
export const num = "text-right font-mono tabular-nums";
