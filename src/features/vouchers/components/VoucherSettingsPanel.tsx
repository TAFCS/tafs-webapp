"use client";

/**
 * ============================================================================
 * SHARED VOUCHER-ISSUANCE SETTINGS FORM
 * ----------------------------------------------------------------------------
 * ONE component, used by BOTH voucher-generation entry points:
 *
 *   1. /fee-challan  (single voucher issuance)            — app/(dashboard)/fee-challan/page.tsx
 *   2. Voucher split modals (balance / unpaid voucher)    — app/(dashboard)/vouchers/page.tsx
 *                                                          — app/(dashboard)/vouchers/deposit/page.tsx
 *   3. Bulk job: "Generate for held-back students"         — src/features/bulk-voucher/HeldBackJobDialog.tsx
 *      (TAFSD-547; the bulk job's own start form does not use this panel yet)
 *   4. Regenerate the latest voucher (TAFSD-550)          — src/features/vouchers/components/RegenerateVoucherModal.tsx
 *      (Vouchers page; backend POST /vouchers/:id/regenerate reissues via create())
 *
 * WHY THIS EXISTS: the split flow must offer the exact same knobs as single
 * issuance (bank, dates, late fee + amount, waive surcharge, parent
 * notification, hold-for-release, reprint fee). Keeping them in one component
 * means the two screens can never drift apart.
 *
 * >>> IF YOU ADD / REMOVE / RENAME A SETTING HERE <<<
 * You MUST mirror it in ALL of these, or one of the two flows will silently
 * ignore it:
 *   • VoucherSettings type + defaultVoucherSettings() (this file)
 *   • tafs-backend  create-voucher.dto.ts             (single issuance contract)
 *   • tafs-backend  split-partially-paid.dto.ts       (split contract)
 *   • tafs-backend  regenerate-voucher.dto.ts         (regenerate contract; picks from CreateVoucherDto)
 *   • tafs-backend  VouchersService.create()          (applies to a fresh voucher)
 *   • tafs-backend  VouchersService.splitPartiallyPaid()  (applies to the balance voucher)
 *   • the FormData / JSON body built on /fee-challan and in both split modals
 * ============================================================================
 */

import { useId, type ReactNode } from "react";
import { Building2, FileText, SlidersHorizontal, type LucideIcon } from "lucide-react";
import { Block, FieldLabel, Segmented, Select, SettingRow, Switch, cx, inputCls } from "@/components/ui";
import type { BankAccount } from "@/lib/bank-accounts.service";
import { todayPk } from "@/lib/report-url-params";

export type BalanceDisposition =
    | "ISSUE_AND_NOTIFY"
    | "ISSUE_AND_RELEASE"
    | "ISSUE_AND_HOLD"
    | "DO_NOT_ISSUE";

export interface VoucherSettings {
    bankAccountId: number | null;
    issueDate: string;
    dueDate: string;
    validityDate: string;
    applyLateFee: boolean;
    lateFeeAmount: number;
    waiveSurcharge: boolean;
    /** Instant "voucher issued" push at generation/release time. */
    sendNotification: boolean;
    /** Create held (invisible to parents) until an admin releases it. */
    holdForRelease: boolean;
    /** TAFSD-419: print the diagonal REVISED stamp on this voucher and every reprint. */
    markRevised: boolean;
    applyReprintFee: boolean;
    reprintFeeAmount: number;
    /**
     * Split-only: what to do with the balance (unpaid) half. Ignored by single
     * issuance. When present, it is the source of truth for sendNotification /
     * holdForRelease (the panel keeps them in sync).
     */
    balanceDisposition: BalanceDisposition;
}

export function defaultVoucherSettings(
    overrides: Partial<VoucherSettings> = {},
): VoucherSettings {
    return {
        bankAccountId: null,
        issueDate: todayPk(),
        dueDate: "",
        validityDate: "",
        applyLateFee: true,
        lateFeeAmount: 1000,
        waiveSurcharge: false,
        sendNotification: true,
        holdForRelease: false,
        markRevised: false,
        applyReprintFee: false,
        reprintFeeAmount: 100,
        balanceDisposition: "ISSUE_AND_NOTIFY",
        ...overrides,
    };
}

/**
 * Translate the split's 4-way disposition into the two underlying flags so the
 * rest of the app (and the backend fallback) stay consistent.
 */
export function applyDisposition(
    s: VoucherSettings,
    disposition: BalanceDisposition,
): VoucherSettings {
    return {
        ...s,
        balanceDisposition: disposition,
        holdForRelease: disposition === "ISSUE_AND_HOLD",
        sendNotification: disposition === "ISSUE_AND_NOTIFY",
    };
}

// Short hint on the tile; the full consequence is in its tooltip.
const DISPOSITION_OPTIONS: {
    value: BalanceDisposition;
    label: string;
    hint: string;
    detail: string;
}[] = [
    {
        value: "ISSUE_AND_NOTIFY",
        label: "Generate and notify parents",
        hint: "Visible now, app notification sent",
        detail: "Balance voucher is created, visible to parents, and an app notification is sent now.",
    },
    {
        value: "ISSUE_AND_RELEASE",
        label: "Generate, don't notify",
        hint: "Visible now, no notification",
        detail: "Balance voucher is created and visible to parents, but no notification is sent. Due / overdue reminders still go out on schedule.",
    },
    {
        value: "ISSUE_AND_HOLD",
        label: "Generate, hold for release",
        hint: "Hidden until released from Pending Release",
        detail: "Balance voucher is created but stays invisible & silent until an admin releases it from the Pending Release page. The issued notification fires then.",
    },
    {
        value: "DO_NOT_ISSUE",
        label: "Don't issue the balance",
        hint: "Split runs, balance waits for a later run",
        detail: "The split still runs (paid receipt, fee split, original voided), but no balance voucher is created. The unpaid amount is left un-issued for a later voucher run.",
    },
];

const DATE_FIELDS = [
    { key: "issueDate", label: "Issued", dot: "bg-brand" },
    { key: "dueDate", label: "Due", dot: "bg-highlight" },
    { key: "validityDate", label: "Valid till", dot: "bg-bad" },
] as const;

/**
 * One group of settings. On a page ("full") it is a Block card; inside a
 * modal ("compact") the caller already supplies the box, so it is a plain
 * titled section.
 */
function Group({ full, icon: Icon, title, children }: { full: boolean; icon: LucideIcon; title: string; children: ReactNode }) {
    if (full) {
        return (
            <Block icon={Icon} title={title}>
                {children}
            </Block>
        );
    }
    return (
        <section>
            <h3 className="mb-3 flex items-center gap-2 text-[13px] font-semibold text-ink">
                <Icon className="h-4 w-4 text-ink-3" aria-hidden />
                {title}
            </h3>
            {children}
        </section>
    );
}

/** An inline amount next to a switch: visible label and unit. */
function AmountField({ label, value, onChange, placeholder }: { label: string; value: number; onChange: (n: number) => void; placeholder?: string }) {
    return (
        <label className="flex items-center gap-2 text-[12px] text-ink-2">
            {label}
            {/* Width on a wrapper: inputCls is w-full, and a w-* beside it loses in the stylesheet. */}
            <span className="block w-24">
                <input type="number" value={value} placeholder={placeholder} onChange={(e) => onChange(Number(e.target.value))} className={cx(inputCls, "text-right tabular-nums")} />
            </span>
        </label>
    );
}

interface Props {
    value: VoucherSettings;
    onChange: (next: VoucherSettings) => void;
    banks: BankAccount[];
    /** "full" = /fee-challan Step 2 grid. "compact" = split modal. */
    variant?: "full" | "compact";
    /** Show the reprint-fee toggle (split modals: yes; /fee-challan handles its own in Step 3). */
    showReprintFee?: boolean;
    /** Show the split-only 4-way "what to do with the balance voucher" control. */
    showBalanceDisposition?: boolean;
    disabled?: boolean;
    /**
     * Lock the Due / Valid Till inputs — the caller has prefilled dates the
     * backend will enforce anyway (e.g. a PAY IMMEDIATELY balance voucher).
     */
    lockDates?: boolean;
    /** Note shown under the timeline, e.g. why the dates are locked. */
    datesNote?: React.ReactNode;
    /** Extra split-only controls (e.g. balance fee-date roll-forward) rendered at the end. */
    children?: React.ReactNode;
}

export default function VoucherSettingsPanel({
    value,
    onChange,
    banks,
    variant = "compact",
    showReprintFee = true,
    showBalanceDisposition = false,
    disabled = false,
    lockDates = false,
    datesNote,
    children,
}: Props) {
    const uid = useId();
    const set = (patch: Partial<VoucherSettings>) => onChange({ ...value, ...patch });

    const doNotIssue =
        showBalanceDisposition && value.balanceDisposition === "DO_NOT_ISSUE";

    // When the disposition control is shown it subsumes the standalone
    // notify / hold toggles — hide those to avoid a contradictory UI.
    const showNotifyHoldToggles = !showBalanceDisposition;

    const full = variant === "full";

    const dateLockReason = (key: (typeof DATE_FIELDS)[number]["key"]) =>
        doNotIssue
            ? "No balance voucher is issued, so this date is unused"
            : lockDates && key !== "issueDate"
              ? "Set by the PAY IMMEDIATELY rule; use your own dates below to change it"
              : undefined;

    return (
        <div className={cx(full ? "space-y-4" : "space-y-6", disabled && "pointer-events-none opacity-50")} aria-disabled={disabled || undefined}>
            {showBalanceDisposition && (
                <Group full={full} icon={FileText} title="Balance voucher">
                    <div role="radiogroup" aria-label="Balance voucher" className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {DISPOSITION_OPTIONS.map((opt) => {
                            const active = value.balanceDisposition === opt.value;
                            return (
                                <button
                                    key={opt.value}
                                    type="button"
                                    role="radio"
                                    aria-checked={active}
                                    title={opt.detail}
                                    onClick={() => onChange(applyDisposition(value, opt.value))}
                                    className={cx(
                                        "flex items-start gap-2.5 rounded-lg border px-3 py-2.5 text-left transition-colors duration-100",
                                        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand",
                                        active ? "border-brand bg-brand-tint" : "border-line bg-canvas hover:border-line-strong",
                                    )}
                                >
                                    <span className={cx("mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border", active ? "border-brand bg-brand" : "border-line-strong bg-canvas")} aria-hidden>
                                        {active && <span className="h-1.5 w-1.5 rounded-full bg-canvas" />}
                                    </span>
                                    <span className="min-w-0">
                                        <span className="block text-[13px] font-semibold text-ink">{opt.label}</span>
                                        <span className="block text-[12px] text-ink-3">{opt.hint}</span>
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                </Group>
            )}

            <Group full={full} icon={Building2} title="Bank and dates">
                <FieldLabel htmlFor={`${uid}-bank`}>Collection bank</FieldLabel>
                <Select
                    id={`${uid}-bank`}
                    value={value.bankAccountId ?? ""}
                    onChange={(v) => set({ bankAccountId: v ? Number(v) : null })}
                >
                    <option value="">Pick a bank account…</option>
                    {banks.map((b) => (
                        <option key={b.id} value={b.id}>
                            {b.bank_name} · {b.account_title} ({b.account_number})
                        </option>
                    ))}
                </Select>

                {/* Issued → Due → Valid till, as a small dotted timeline. On
                    phones the three dates stack as plain fields, without it. */}
                <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
                    {DATE_FIELDS.map((f, i) => {
                        const reason = dateLockReason(f.key);
                        return (
                            <div key={f.key} className="min-w-0">
                                <div className="mb-2 hidden items-center gap-2 sm:flex" aria-hidden>
                                    <span className={cx("h-2.5 w-2.5 shrink-0 rounded-full", f.dot)} />
                                    {i < DATE_FIELDS.length - 1 && <span className="flex-1 border-t-2 border-dotted border-line-strong" />}
                                </div>
                                <FieldLabel htmlFor={`${uid}-${f.key}`}>{f.label}</FieldLabel>
                                <input
                                    id={`${uid}-${f.key}`}
                                    type="date"
                                    value={value[f.key]}
                                    disabled={!!reason}
                                    title={reason}
                                    onChange={(e) => set({ [f.key]: e.target.value } as Partial<VoucherSettings>)}
                                    className={cx(inputCls, "tabular-nums")}
                                />
                            </div>
                        );
                    })}
                </div>
                {doNotIssue ? (
                    <p className="mt-2 text-[12px] text-ink-3">No balance voucher is issued, so these dates are unused.</p>
                ) : (
                    datesNote && <div className="mt-3 space-y-2">{datesNote}</div>
                )}
            </Group>

            <Group full={full} icon={SlidersHorizontal} title="Rules">
                <SettingRow title="Late fee after the due date" hint={value.applyLateFee ? "Added if paid after the due date" : "No late fee on this voucher"}>
                    {value.applyLateFee && (
                        <AmountField label="Amount (Rs)" value={value.lateFeeAmount} onChange={(n) => set({ lateFeeAmount: n })} />
                    )}
                    <Switch label="Late fee after the due date" checked={value.applyLateFee} onChange={(v) => set({ applyLateFee: v })} />
                </SettingRow>

                <SettingRow
                    title="Arrear surcharge"
                    hint={value.waiveSurcharge ? "Rs 1,000 per arrear month is forgiven" : "Rs 1,000 on each unpaid past month"}
                >
                    <div className="w-40">
                        <Segmented
                            label="Arrear surcharge"
                            value={value.waiveSurcharge ? "waive" : "charge"}
                            onChange={(v) => set({ waiveSurcharge: v === "waive" })}
                            options={[
                                { value: "charge", label: "Charge" },
                                { value: "waive", label: "Waive" },
                            ]}
                        />
                    </div>
                </SettingRow>

                {showNotifyHoldToggles && (
                    <>
                        <SettingRow
                            title="Hold until released"
                            hint={value.holdForRelease ? "Hidden from parents until an admin releases it" : "Parents see it as soon as it is issued"}
                        >
                            <Switch label="Hold until released" checked={value.holdForRelease} onChange={(v) => set({ holdForRelease: v })} />
                        </SettingRow>
                        <SettingRow
                            title="Notify parents"
                            hint={
                                value.holdForRelease
                                    ? "Held vouchers notify parents on release"
                                    : value.sendNotification
                                      ? "In the parent app, the moment it is issued"
                                      : "No push now; due reminders still go out"
                            }
                        >
                            <span title={value.holdForRelease ? "Held vouchers notify parents when they are released" : undefined}>
                                <Switch label="Notify parents" checked={value.sendNotification} disabled={value.holdForRelease} onChange={(v) => set({ sendNotification: v })} />
                            </span>
                        </SettingRow>
                    </>
                )}

                {!doNotIssue && (
                    <SettingRow
                        title="Stamp as REVISED"
                        hint={showBalanceDisposition ? "Always on a PAY IMMEDIATELY balance voucher" : "On this voucher and every reprint"}
                    >
                        <Switch label="Stamp as REVISED" checked={value.markRevised} disabled={disabled} onChange={(v) => set({ markRevised: v })} />
                    </SettingRow>
                )}

                {showReprintFee && (
                    <SettingRow title="Reprint fee" hint={doNotIssue ? "No balance voucher is issued" : "Charged on this voucher"}>
                        {value.applyReprintFee && !doNotIssue && (
                            <AmountField label="Amount (Rs)" value={value.reprintFeeAmount} placeholder="100" onChange={(n) => set({ reprintFeeAmount: n })} />
                        )}
                        <span title={doNotIssue ? "No balance voucher is issued" : undefined}>
                            <Switch
                                label="Reprint fee"
                                checked={value.applyReprintFee}
                                disabled={doNotIssue}
                                onChange={(v) =>
                                    set({
                                        applyReprintFee: v,
                                        reprintFeeAmount: value.reprintFeeAmount || 100,
                                    })
                                }
                            />
                        </span>
                    </SettingRow>
                )}
            </Group>

            {children}
        </div>
    );
}
