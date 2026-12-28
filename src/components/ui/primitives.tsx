"use client";

// The building blocks every redesigned page uses (DESIGN.md §6). Flat colour
// from the design tokens, hairline borders, pill buttons, 8px fields and 12px
// containers. No blur, no gradients, no glows, no dark: variants (the app is
// forced light). Import from "@/components/ui".
import { useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from "react";
import { ChevronsUpDown, X, type LucideIcon } from "lucide-react";
import { directCdnUrl } from "@/lib/media-url";

export function cx(...parts: Array<string | false | null | undefined>) {
    return parts.filter(Boolean).join(" ");
}

// ─── Buttons ─────────────────────────────────────────────────────────────────

export type ButtonVariant = "primary" | "cta" | "secondary" | "ink" | "onInk" | "ghost" | "danger";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
    variant?: ButtonVariant;
    size?: "md" | "sm";
};

/** Button classes, for a Link or label that has to look like a button. */
export function buttonCls(variant: ButtonVariant = "secondary", size: "md" | "sm" = "md", className?: string) {
    return cx(
        "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full font-semibold transition-colors duration-100",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2",
        "disabled:cursor-not-allowed disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50",
        size === "md" ? "h-9 px-4 text-[13px]" : "h-7 px-3 text-[12px]",
        variant === "primary" && "bg-brand text-white hover:bg-brand-ink-2",
        variant === "cta" && "bg-highlight-ink text-white hover:bg-highlight-ink/90",
        variant === "secondary" && "bg-fill text-ink hover:bg-fill-2",
        variant === "ink" && "bg-brand-ink text-white hover:bg-brand-ink-2",
        variant === "onInk" && "bg-brand-ink-2 text-white hover:bg-brand-line",
        variant === "ghost" && "text-ink-2 hover:bg-fill hover:text-ink",
        variant === "danger" && "bg-bad text-white hover:bg-bad/90",
        className,
    );
}

/**
 * One orange "cta" per page, for its main action. "primary" (blue) confirms
 * inside menus and sheets; "secondary" (grey) is every other action.
 */
export function Button({ variant = "secondary", size = "md", className, ...rest }: ButtonProps) {
    return <button type="button" {...rest} className={buttonCls(variant, size, className)} />;
}

/** A round icon-only button. Always pass a label. */
export function IconButton({ icon: Icon, label, className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { icon: LucideIcon; label: string }) {
    return (
        <button
            type="button"
            aria-label={label}
            title={label}
            {...rest}
            className={cx(
                "flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-ink-2 transition-colors duration-100 hover:bg-fill hover:text-ink",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand disabled:cursor-not-allowed disabled:opacity-40",
                className,
            )}
        >
            <Icon className="h-4 w-4" aria-hidden />
        </button>
    );
}

// ─── Fields ──────────────────────────────────────────────────────────────────

/** Field base without a size or colour: add both. */
export const fieldCls =
    "rounded-lg border text-[13px] placeholder:text-ink-3 transition-colors duration-100 " +
    "focus:outline-none focus:border-brand focus:bg-canvas focus:ring-[3px] focus:ring-brand/20 disabled:cursor-not-allowed disabled:opacity-60";
/** A rounded search field with room for an icon on the left. */
export const searchCls =
    "h-10 w-full rounded-full border pl-10 pr-9 text-[14px] placeholder:text-ink-3 transition-colors duration-100 " +
    "focus:outline-none focus:border-brand focus:bg-canvas focus:ring-[3px] focus:ring-brand/20 disabled:cursor-not-allowed disabled:opacity-60";
/**
 * The input look with no size. Use it with your own height, width and padding
 * (`cx(inputBox, "h-8 w-24 px-2")`): Tailwind does not let a later class
 * override one already in `inputCls`, so `cx(inputCls, "w-24")` stays full width.
 */
export const inputBox = `${fieldCls} border-line bg-canvas text-ink hover:border-line-strong`;
/** The standard input: 36px, full width, white with a hairline. */
export const inputCls = `h-9 w-full px-3 ${inputBox}`;

/**
 * An amount of money (TAFSD-835). Only typing changes it: a plain number box
 * also moves by 0.01 when it is scrolled over, on the up and down keys, and from
 * its own small arrows, which once saved salaries of 45,000 as 44,999.97.
 */
export function AmountInput({ className, onWheel, onKeyDown, ...rest }: Omit<InputHTMLAttributes<HTMLInputElement>, "type">) {
    return (
        <input
            min={0}
            step="0.01"
            inputMode="decimal"
            {...rest}
            type="number"
            // Out of focus, a number box ignores the wheel and the page scrolls as usual.
            onWheel={(e) => {
                e.currentTarget.blur();
                onWheel?.(e);
            }}
            onKeyDown={(e) => {
                if (e.key === "ArrowUp" || e.key === "ArrowDown") e.preventDefault();
                onKeyDown?.(e);
            }}
            className={cx(
                className,
                "[appearance:textfield] [&::-webkit-inner-spin-button]:m-0 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:m-0 [&::-webkit-outer-spin-button]:appearance-none",
            )}
        />
    );
}

/** A visible label over a field. Every input has one (DESIGN.md §6). */
export function FieldLabel({ children, htmlFor, icon: Icon }: { children: ReactNode; htmlFor?: string; icon?: LucideIcon }) {
    return (
        <label htmlFor={htmlFor} className="mb-1.5 flex items-center gap-1.5 text-[12px] font-medium text-ink-2">
            {Icon && <Icon className="h-3.5 w-3.5 text-ink-3" aria-hidden />}
            {children}
        </label>
    );
}

/** Label, control and an optional one-line hint. */
export function Field({ label, hint, htmlFor, children }: { label: string; hint?: string; htmlFor?: string; children: ReactNode }) {
    return (
        <div className="min-w-0">
            <FieldLabel htmlFor={htmlFor}>{label}</FieldLabel>
            {children}
            {hint && <p className="mt-1 text-[12px] text-ink-3">{hint}</p>}
        </div>
    );
}

export function Select({
    value,
    onChange,
    children,
    disabled,
    id,
    className,
    title,
    "aria-label": ariaLabel,
}: {
    value: string | number;
    onChange: (v: string) => void;
    children: ReactNode;
    disabled?: boolean;
    id?: string;
    className?: string;
    title?: string;
    "aria-label"?: string;
}) {
    return (
        <div className={cx("relative", className)}>
            <select id={id} value={value} disabled={disabled} title={title} aria-label={ariaLabel} onChange={(e) => onChange(e.target.value)} className={cx(inputBox, "h-9 w-full appearance-none pl-3 pr-8")}>
                {children}
            </select>
            <ChevronsUpDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-3" aria-hidden />
        </div>
    );
}

export function Checkbox({ checked, onChange, label, disabled, title }: { checked: boolean; onChange: (v: boolean) => void; label?: string; disabled?: boolean; title?: string }) {
    return (
        <input
            type="checkbox"
            checked={checked}
            disabled={disabled}
            title={title}
            aria-label={label}
            onChange={(e) => onChange(e.target.checked)}
            className="h-4 w-4 cursor-pointer rounded-[4px] border-line-strong accent-[var(--color-brand)] disabled:cursor-not-allowed"
        />
    );
}

/** On / off for one rule. Pair it with a SettingRow or a visible label. */
export function Switch({ checked, onChange, label, disabled, title }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean; /** Say why when disabled. */ title?: string }) {
    return (
        <button
            type="button"
            role="switch"
            aria-checked={checked}
            aria-label={label}
            title={title}
            disabled={disabled}
            onClick={() => onChange(!checked)}
            className={cx(
                "relative h-[22px] w-[38px] shrink-0 rounded-full transition-colors duration-150",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50",
                checked ? "bg-brand" : "bg-fill-2",
            )}
        >
            <span className={cx("absolute top-[2px] h-[18px] w-[18px] rounded-full bg-white shadow-thumb transition-[left] duration-150", checked ? "left-[18px]" : "left-[2px]")} />
        </button>
    );
}

/** Two or three mutually exclusive choices. */
export function Segmented<T extends string>({ value, options, onChange, disabled, label }: { value: T; options: Array<{ value: T; label: string }>; onChange: (v: T) => void; disabled?: boolean; label: string }) {
    return (
        <div role="radiogroup" aria-label={label} className={cx("flex rounded-lg bg-fill p-0.5", disabled && "opacity-50")}>
            {options.map((o) => {
                const on = o.value === value;
                return (
                    <button
                        key={o.value}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        disabled={disabled}
                        onClick={() => onChange(o.value)}
                        className={cx("h-7 flex-1 whitespace-nowrap rounded-md px-3 text-[13px] font-medium transition-colors duration-100 disabled:cursor-not-allowed", on ? "bg-canvas text-ink shadow-thumb" : "text-ink-2 hover:text-ink")}
                    >
                        {o.label}
                    </button>
                );
            })}
        </div>
    );
}

/** A toggle capsule: grey at rest, ink when chosen. Filters, tabs and choices use it. */
export const pillCls = (on: boolean) =>
    cx(
        "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-4 text-[13px] font-semibold transition-colors duration-100",
        on ? "bg-brand-ink text-white hover:bg-brand-ink-2" : "bg-fill text-ink hover:bg-fill-2",
    );

/** Pill tabs: grey capsules, the active one ink, with an optional count. */
export function Tabs<T extends string>({ tabs, value, onChange, className }: { tabs: Array<{ id: T; label: string; count?: number }>; value: T; onChange: (t: T) => void; className?: string }) {
    return (
        <div role="tablist" className={cx("flex max-w-full gap-1.5 overflow-x-auto", className)}>
            {tabs.map((t) => {
                const on = t.id === value;
                return (
                    <button key={t.id} type="button" role="tab" aria-selected={on} onClick={() => onChange(t.id)} className={cx(pillCls(on), "h-8")}>
                        {t.label}
                        {t.count != null && <span className={cx("text-[12px] tabular-nums", on ? "text-highlight" : "text-ink-3")}>{t.count}</span>}
                    </button>
                );
            })}
        </div>
    );
}

// ─── Surfaces ────────────────────────────────────────────────────────────────

/** A white card with a hairline: tables, lists and blocks of settings sit in one. */
export function Panel({ children, className, id }: { children: ReactNode; className?: string; id?: string }) {
    return (
        <div id={id} className={cx("rounded-xl border border-line bg-canvas", className)}>
            {children}
        </div>
    );
}

/** A card with a small icon tile and a title, for one block of settings or facts. */
export function Block({ icon: Icon, title, aside, children, className }: { icon?: LucideIcon; title: string; aside?: ReactNode; children: ReactNode; className?: string }) {
    return (
        <Panel className={cx("p-5", className)}>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <h2 className="flex items-center gap-2.5 text-[15px] font-semibold text-ink">
                    {Icon && (
                        <span className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-brand-tint text-brand">
                            <Icon className="h-4 w-4" aria-hidden />
                        </span>
                    )}
                    {title}
                </h2>
                {aside}
            </div>
            {children}
        </Panel>
    );
}

/** One rule in a Block: what it is, a few words on what it does, its control on the right. */
export function SettingRow({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
    return (
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b border-line py-3.5 first:pt-0 last:border-0 last:pb-0">
            <div className="min-w-0">
                <p className="text-[14px] font-medium text-ink">{title}</p>
                {hint && <p className="text-[12px] text-ink-3">{hint}</p>}
            </div>
            <div className="flex items-center gap-3">{children}</div>
        </div>
    );
}

/** The dark band: navy ground, white type. The thing a page is about sits on it. */
export function InkBand({ children, className }: { children: ReactNode; className?: string }) {
    return <section className={cx("rounded-2xl bg-brand-ink p-4 text-white sm:p-5", className)}>{children}</section>;
}

/** A read-only fact on the ink band: grey label, white value. */
export function InkChip({ label, children, title }: { label: string; children: ReactNode; title?: string }) {
    return (
        <span title={title} className="inline-flex h-9 max-w-full items-center gap-1.5 rounded-full bg-brand-ink-2 px-4 text-[13px]">
            <span className="text-on-brand-2">{label}</span>
            <span className="truncate font-semibold text-white">{children}</span>
        </span>
    );
}

/** A tinted message. Keep it to a line or two; long explanations belong in a hint or a tooltip. */
export function Banner({ tone = "info", icon: Icon, title, children, onClose }: { tone?: "info" | "ok" | "warn" | "bad"; icon?: LucideIcon; title?: string; children?: ReactNode; onClose?: () => void }) {
    return (
        <div
            className={cx("flex items-start gap-3 rounded-xl px-4 py-3", tone === "info" && "bg-brand-tint", tone === "ok" && "bg-ok-tint", tone === "warn" && "bg-warn-tint", tone === "bad" && "bg-bad-tint")}
            role={tone === "bad" ? "alert" : "status"}
        >
            {Icon && <Icon className={cx("mt-0.5 h-4 w-4 shrink-0", tone === "info" && "text-brand", tone === "ok" && "text-ok", tone === "warn" && "text-warn", tone === "bad" && "text-bad")} aria-hidden />}
            <div className="min-w-0 flex-1 text-[13px] leading-5 text-ink-2">
                {title && <p className="font-semibold text-ink">{title}</p>}
                {children}
            </div>
            {onClose && (
                <button type="button" onClick={onClose} className="rounded-full p-1 text-ink-3 hover:bg-canvas hover:text-ink" aria-label="Dismiss">
                    <X className="h-4 w-4" />
                </button>
            )}
        </div>
    );
}

/** A one-line state as a pill: unsaved changes, locked rows, a settled year. */
export function StatusPill({ tone = "neutral", icon: Icon, children, onClose, title }: { tone?: "neutral" | "ok" | "highlight" | "bad"; icon?: LucideIcon; children: ReactNode; onClose?: () => void; title?: string }) {
    const dot = tone === "ok" ? "bg-ok" : tone === "highlight" ? "bg-highlight" : tone === "bad" ? "bg-bad" : null;
    return (
        <span
            title={title}
            className={cx(
                "inline-flex min-h-8 max-w-full items-center gap-2 rounded-[16px] py-1 text-[13px] leading-[18px]",
                onClose ? "pl-3 pr-1" : "px-3",
                tone === "neutral" && "bg-fill text-ink-2",
                tone === "ok" && "bg-ok-tint text-ink",
                tone === "highlight" && "bg-highlight-tint text-ink",
                tone === "bad" && "bg-bad-tint text-ink",
            )}
        >
            {Icon ? <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden /> : dot && <span className={cx("h-2 w-2 shrink-0 rounded-full", dot)} aria-hidden />}
            {children}
            {onClose && (
                <button type="button" onClick={onClose} aria-label="Dismiss" className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-ink-3 hover:bg-canvas hover:text-ink">
                    <X className="h-3.5 w-3.5" />
                </button>
            )}
        </span>
    );
}

// ─── Status and data ─────────────────────────────────────────────────────────

export type Tone = "ok" | "warn" | "bad" | "info" | "muted";

export const TONE_DOT: Record<Tone, string> = { ok: "bg-ok", warn: "bg-warn", bad: "bg-bad", info: "bg-brand", muted: "bg-line-strong" };

/** Status in a table: a coloured dot and a word. Never a filled badge. */
export function Status({ tone, children, title }: { tone: Tone; children: ReactNode; title?: string }) {
    return (
        <span title={title} className={cx("inline-flex items-center gap-1.5 whitespace-nowrap text-[13px]", tone === "bad" ? "text-bad" : "text-ink-2")}>
            <span className={cx("h-2 w-2 shrink-0 rounded-full", TONE_DOT[tone])} aria-hidden />
            {children}
        </span>
    );
}

/** A small label: a category, a code, an adjustment. */
export function Tag({ children, title, tone = "neutral" }: { children: ReactNode; title?: string; tone?: "neutral" | "brand" | "highlight" | "ok" | "warn" | "bad" }) {
    return (
        <span
            title={title}
            className={cx(
                "inline-flex h-5 items-center whitespace-nowrap rounded-md px-1.5 text-[11px] font-medium",
                tone === "neutral" && "bg-fill text-ink-2",
                tone === "brand" && "bg-brand-tint text-brand",
                tone === "highlight" && "bg-highlight-tint text-highlight-ink",
                tone === "ok" && "bg-ok-tint text-ok",
                tone === "warn" && "bg-warn-tint text-warn",
                tone === "bad" && "bg-bad-tint text-bad",
            )}
        >
            {children}
        </span>
    );
}

export function initialsOf(name: string) {
    return name
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((w) => w[0])
        .join("")
        .toUpperCase();
}

export function Avatar({ name, src, size = 32, tone = "brand" }: { name: string; /** Their photo; initials show without one, or when it fails to load. */ src?: string | null; size?: number; tone?: "brand" | "ink" | "highlight" }) {
    const url = directCdnUrl(src);
    const [failedUrl, setFailedUrl] = useState<string | null>(null);
    if (url && url !== failedUrl) {
        return (
            // eslint-disable-next-line @next/next/no-img-element -- a CDN photo at a fixed small size
            <img
                src={url}
                alt=""
                width={size}
                height={size}
                style={{ width: size, height: size }}
                className="shrink-0 rounded-full bg-fill object-cover"
                onError={() => setFailedUrl(url)}
            />
        );
    }
    return (
        <span
            aria-hidden
            style={{ width: size, height: size, fontSize: Math.round(size * 0.36) }}
            className={cx(
                "inline-flex shrink-0 items-center justify-center rounded-full font-semibold",
                tone === "brand" && "bg-brand-tint text-brand",
                tone === "ink" && "bg-brand-ink text-white",
                tone === "highlight" && "bg-highlight-ink text-white",
            )}
        >
            {initialsOf(name)}
        </span>
    );
}

/** An empty or nothing-found state: an icon, a line, what to do next. */
export function EmptyState({ icon: Icon, title, children, action }: { icon?: LucideIcon; title: string; children?: ReactNode; action?: ReactNode }) {
    return (
        <div className="px-4 py-12 text-center sm:px-6">
            {Icon && (
                <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-brand-tint text-brand">
                    <Icon className="h-5 w-5" aria-hidden />
                </span>
            )}
            <p className="mt-3 text-[15px] font-semibold text-ink">{title}</p>
            {children && <p className="mx-auto mt-1 max-w-[440px] text-[13px] text-ink-2">{children}</p>}
            {action && <div className="mt-4 flex flex-wrap justify-center gap-2">{action}</div>}
        </div>
    );
}

// ─── Tables ──────────────────────────────────────────────────────────────────

const thBase = "h-10 whitespace-nowrap border-b border-line bg-canvas px-3 text-[12px] font-medium text-ink-3";
/** Header cell: 12px grey label on white, hairline under it. */
export const th = `${thBase} text-left`;
/** Header cell for a money or count column (`num` can't override th's text-left). */
export const thNum = `${thBase} text-right tabular-nums`;
/** Body cell: 13px ink, 48px rows, hairline between rows. */
export const td = "h-12 border-b border-line px-3 text-[13px] text-ink";
/** Add to th / td for money and counts. */
export const num = "text-right tabular-nums";
/** Row hover. */
export const rowCls = "hover:bg-sunken";
