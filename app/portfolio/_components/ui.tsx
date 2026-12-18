// Shared primitives for the portfolio. Every one of them follows DESIGN.md:
// flat colour, hairline borders, 8px controls and 12px containers, and the one
// raised-control shadow (shadow-thumb) on buttons, segment thumbs and knobs.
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
    return <code className="rounded-md bg-fill px-1 py-0.5 font-mono text-[0.9em] text-ink">{children}</code>;
}

// ─── Controls ────────────────────────────────────────────────────────────────

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
    variant?: "primary" | "cta" | "secondary" | "ink" | "onInk" | "ghost" | "danger";
    size?: "md" | "sm";
};

export function Button({ variant = "secondary", size = "md", className, ...rest }: ButtonProps) {
    return (
        <button
            type="button"
            {...rest}
            className={cx(
                "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full font-semibold transition-colors duration-100",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2",
                "disabled:cursor-not-allowed disabled:opacity-50",
                size === "md" ? "h-9 px-4 text-[13px]" : "h-7 px-3 text-[12px]",
                variant === "primary" && "bg-brand text-white hover:bg-[#1f4e81] active:bg-[#1a4473]",
                variant === "cta" && "bg-highlight-ink text-white hover:bg-[#9c4519] active:bg-[#873b15]",
                variant === "secondary" && "bg-fill text-ink hover:bg-fill-2",
                variant === "ink" && "bg-brand-ink text-white hover:bg-brand-ink-2",
                variant === "onInk" && "bg-brand-ink-2 text-white hover:bg-brand-line",
                variant === "ghost" && "text-ink-2 hover:bg-fill hover:text-ink",
                variant === "danger" && "bg-bad text-white hover:bg-[#9a1e14]",
                className,
            )}
        />
    );
}

/** Field base: pick a border colour and fill with it. */
export const fieldCls =
    "rounded-lg border text-[13px] placeholder:text-ink-3 transition-colors duration-100 " +
    "focus:outline-none focus:border-brand focus:bg-canvas focus:ring-[3px] focus:ring-brand/20 disabled:cursor-not-allowed disabled:opacity-60";
/** A 40px rounded search field; add a border colour and fill. */
export const searchCls =
    "h-10 w-full rounded-full border pl-10 pr-9 text-[14px] placeholder:text-ink-3 transition-colors duration-100 " +
    "focus:outline-none focus:border-brand focus:bg-canvas focus:ring-[3px] focus:ring-brand/20 disabled:cursor-not-allowed disabled:opacity-60";
/** The input look with no size: add a height, width and padding (a later class can't override ones in inputCls). */
export const inputBox = `${fieldCls} border-line bg-canvas text-ink hover:border-line-strong`;
/** White with a hairline, so it reads on the white sheet and on a tinted surface alike. 32px, full width. */
export const inputCls = `h-8 w-full px-3 ${inputBox}`;

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
    return (
        <label className="block">
            <span className="mb-1.5 block text-[13px] font-medium text-ink">{label}</span>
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
                "relative h-[22px] w-[38px] shrink-0 rounded-full transition-colors duration-150",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2",
                checked ? "bg-brand" : "bg-fill-2",
            )}
        >
            <span
                className={cx(
                    "absolute top-[2px] h-[18px] w-[18px] rounded-full bg-white shadow-thumb transition-[left] duration-150",
                    checked ? "left-[18px]" : "left-[2px]",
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
                "inline-flex h-5 items-center whitespace-nowrap rounded-md px-1.5 text-[11px] font-medium",
                tone === "neutral" && "bg-fill text-ink-2",
                tone === "brand" && "bg-brand-tint text-brand",
                tone === "highlight" && "bg-highlight-tint text-highlight-ink",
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
        <div className="flex w-full overflow-hidden rounded-full bg-fill" style={{ height }} role="img" aria-label={segments.map((s) => `${s.label} ${n0(s.value)}`).join(", ")}>
            {segments.map((s) =>
                s.value > 0 ? <span key={s.label} className={TONE_BG[s.tone]} style={{ width: `${(s.value / total) * 100}%` }} /> : null,
            )}
        </div>
    );
}

export function Kpi({ label, value, sub, children }: { label: string; value: string; sub?: ReactNode; children?: ReactNode }) {
    return (
        <div className="min-w-0 rounded-xl border border-line bg-canvas p-4">
            <p className="text-[12px] text-ink-3">{label}</p>
            <p className="mt-1 truncate text-[24px] font-semibold leading-8 tracking-[-0.02em] text-ink tabular-nums">{value}</p>
            {sub && <p className="mt-0.5 text-[12px] text-ink-3">{sub}</p>}
            {children && <div className="mt-3">{children}</div>}
        </div>
    );
}

// ─── Table ───────────────────────────────────────────────────────────────────

export const th = "h-10 border-b border-line bg-canvas px-3 text-left text-[12px] font-medium text-ink-3";
export const td = "h-12 whitespace-nowrap border-b border-line px-3 text-[13px] text-ink";
export const num = "text-right tabular-nums";
