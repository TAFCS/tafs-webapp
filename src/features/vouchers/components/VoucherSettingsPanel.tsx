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

import { voucherDateError } from "@/lib/voucher-date-order";
import { Bell, Building2, Calendar, FileText, Info, Lock, AlertCircle, Printer } from "lucide-react";
import type { BankAccount } from "@/lib/bank-accounts.service";
import { todayPk } from "@/lib/report-url-params";
import { AmountInput, Segmented, Select, cx, inputCls } from "@/components/ui";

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

const DISPOSITION_OPTIONS: {
    value: BalanceDisposition;
    label: string;
    hint: string;
}[] = [
    {
        value: "ISSUE_AND_NOTIFY",
        label: "Generate & notify parents",
        hint: "Balance voucher is created, visible to parents, and an app notification is sent now.",
    },
    {
        value: "ISSUE_AND_RELEASE",
        label: "Generate, don't notify",
        hint: "Balance voucher is created and visible to parents, but no notification is sent. Due / overdue reminders still go out on schedule.",
    },
    {
        value: "ISSUE_AND_HOLD",
        label: "Generate, hold for release",
        hint: "Balance voucher is created but stays invisible & silent until an admin releases it from the Pending Release page. The issued notification fires then.",
    },
    {
        value: "DO_NOT_ISSUE",
        label: "Don't issue the balance",
        hint: "The split still runs (paid receipt, fee split, original voided), but no balance voucher is created. The unpaid amount is left un-issued for a later voucher run.",
    },
];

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
    const set = (patch: Partial<VoucherSettings>) => onChange({ ...value, ...patch });

    const doNotIssue =
        showBalanceDisposition && value.balanceDisposition === "DO_NOT_ISSUE";
    const dateError = !doNotIssue && voucherDateError(value);

    // When the disposition control is shown it subsumes the standalone
    // notify / hold toggles — hide those to avoid a contradictory UI.
    const showNotifyHoldToggles = !showBalanceDisposition;

    // "full" is the page's own look, built from the UI kit. "compact" is the one
    // the voucher modals use. Every setting below is still written once.
    const full = variant === "full";

    const words = (text: string) => (full ? text.charAt(0) + text.slice(1).toLowerCase() : text);

    const sectionTitle = (icon: React.ReactNode, text: string) => full ? (
        <h3 className="text-[13px] font-semibold text-ink">{words(text)}</h3>
    ) : (
        <div className="flex items-center gap-3">
            {icon}
            <h3 className="text-[12px] font-semibold text-ink">
                {text}
            </h3>
        </div>
    );

    const gridClass = full
        ? "grid grid-cols-1 gap-x-6 gap-y-5 sm:grid-cols-2 xl:grid-cols-4"
        : "grid grid-cols-1 gap-6";
    const sectionClass = full ? "min-w-0 space-y-2" : "space-y-3";
    const wideSectionClass = full ? "min-w-0 space-y-2 sm:col-span-2" : "space-y-3";
    const labelClass = full ? "block text-[12px] font-medium text-ink-2" : "text-[12px] font-semibold text-ink-3 ml-0.5";
    const hintClass = full ? "text-[12px] text-ink-3" : "text-[11px] font-medium text-ink-3 ml-0.5";

    /** A two-way choice: `on` is the second option. */
    const choice = (
        label: string,
        on: boolean,
        onPick: (on: boolean) => void,
        [offLabel, onLabel]: [string, string],
        [offTone, onTone]: [string, string],
        locked = false,
    ) =>
        full ? (
            <Segmented
                label={label}
                value={on ? "on" : "off"}
                disabled={locked}
                onChange={(v) => onPick(v === "on")}
                options={[
                    { value: "off", label: words(offLabel) },
                    { value: "on", label: words(onLabel) },
                ]}
            />
        ) : (
            <div className={`flex items-center gap-3 bg-fill p-1.5 rounded-xl border border-line ${locked ? "opacity-40 pointer-events-none" : ""}`}>
                {[
                    { text: offLabel, value: false, tone: offTone },
                    { text: onLabel, value: true, tone: onTone },
                ].map((o) => (
                    <button
                        key={o.text}
                        type="button"
                        onClick={() => onPick(o.value)}
                        className={`flex-1 h-9 rounded-xl text-[11px] font-semibold transition-all ${on === o.value ? `bg-canvas ${o.tone}` : "text-ink-3"}`}
                    >
                        {o.text}
                    </button>
                ))}
            </div>
        );

    const bankOptions = (
        <>
            <option value="">Select bank account…</option>
            {banks.map((b) => (
                <option key={b.id} value={b.id}>
                    {b.bank_name} — {b.account_title} ({b.account_number})
                </option>
            ))}
        </>
    );

    return (
        <div
            className={`space-y-8 ${disabled ? "opacity-50 pointer-events-none" : ""}`}
        >
            {showBalanceDisposition && (
                <div className="space-y-3">
                    {sectionTitle(
                        <FileText className="h-4 w-4 text-brand" />,
                        "Balance Voucher",
                    )}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {DISPOSITION_OPTIONS.map((opt) => {
                            const active = value.balanceDisposition === opt.value;
                            return (
                                <button
                                    key={opt.value}
                                    type="button"
                                    onClick={() => onChange(applyDisposition(value, opt.value))}
                                    className={`text-left p-3.5 rounded-xl border transition-all ${
                                        active
                                            ? "border-brand bg-brand-tint ring-2 ring-brand/20"
                                            : "border-line hover:border-brand"
                                    }`}
                                >
                                    <span
                                        className={`block text-[12px] font-semibold ${
                                            active ? "text-brand" : "text-ink-2"
                                        }`}
                                    >
                                        {opt.label}
                                    </span>
                                    <span className="block text-[11px] font-medium text-ink-3 mt-1 leading-snug">
                                        {opt.hint}
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                </div>
            )}

            <div className={gridClass}>
                {/* Collection bank */}
                <div className={wideSectionClass}>
                    {sectionTitle(
                        <Building2 className="h-4 w-4 text-brand" />,
                        "Collection Bank",
                    )}
                    {full ? (
                        <>
                            <label htmlFor="voucher-bank" className={labelClass}>Bank account</label>
                            <Select
                                id="voucher-bank"
                                value={value.bankAccountId ?? ""}
                                onChange={(v) => set({ bankAccountId: v ? Number(v) : null })}
                            >
                                {bankOptions}
                            </Select>
                        </>
                    ) : (
                        <select
                            value={value.bankAccountId ?? ""}
                            onChange={(e) =>
                                set({ bankAccountId: e.target.value ? Number(e.target.value) : null })
                            }
                            className="w-full h-12 px-4 bg-sunken border border-line rounded-xl text-[13px] font-semibold focus:outline-none focus:ring-4 focus:ring-brand/20 focus:border-brand transition-all"
                        >
                            {bankOptions}
                        </select>
                    )}
                </div>

                {/* Timeline */}
                <div className={wideSectionClass}>
                    {sectionTitle(
                        <Calendar className="h-4 w-4 text-brand" />,
                        "Voucher Timeline",
                    )}
                    <div className={full ? "grid grid-cols-1 gap-3 sm:grid-cols-3" : "grid grid-cols-3 gap-3"}>
                        {[
                            { key: "issueDate" as const, label: "Issue" },
                            { key: "dueDate" as const, label: "Due" },
                            { key: "validityDate" as const, label: "Valid Till" },
                        ].map((f) => {
                            const locked = lockDates && f.key !== "issueDate";
                            return (
                                <div key={f.key} className={full ? "min-w-0 space-y-2" : "space-y-1.5"}>
                                    <label htmlFor={full ? `voucher-${f.key}` : undefined} className={labelClass}>
                                        {words(f.label)}
                                    </label>
                                    <input
                                        id={full ? `voucher-${f.key}` : undefined}
                                        type="date"
                                        value={value[f.key]}
                                        disabled={doNotIssue || locked}
                                        title={full && locked ? "Set by the PAY IMMEDIATELY rule. Tick “Use my own” below to change it." : undefined}
                                        onChange={(e) => set({ [f.key]: e.target.value } as Partial<VoucherSettings>)}
                                        className={
                                            full
                                                ? cx(inputCls, "tabular-nums")
                                                : `w-full h-11 px-3 bg-sunken border border-line rounded-xl text-[12px] font-semibold focus:ring-4 focus:ring-brand/20 focus:border-brand transition-all disabled:opacity-40 ${
                                                      f.key === "validityDate" ? "text-bad" : ""
                                                  }`
                                        }
                                    />
                                </div>
                            );
                        })}
                    </div>
                    {doNotIssue && (
                        <p className={hintClass}>
                            No balance voucher is issued, so these dates are unused.
                        </p>
                    )}
                    {dateError && <p role="alert" className="text-[12px] font-medium text-bad">{dateError}</p>}
                    {!doNotIssue && datesNote}
                </div>

                {/* Late surcharge. "None" is the second choice, hence the flipped value. */}
                <div className={sectionClass}>
                    {sectionTitle(
                        <AlertCircle className="h-4 w-4 text-bad" />,
                        "Due-Date Late Fee",
                    )}
                    {choice("Due-date late fee", !value.applyLateFee, (none) => set({ applyLateFee: !none }), ["Apply", "None"], ["text-bad", "text-ink-3"])}
                    {value.applyLateFee && (
                        <div className="space-y-1.5">
                            <label htmlFor={full ? "voucher-late-fee" : undefined} className={labelClass}>
                                Amount (PKR)
                            </label>
                            {full ? (
                                <AmountInput
                                    id="voucher-late-fee"
                                    value={value.lateFeeAmount}
                                    onChange={(e) => set({ lateFeeAmount: Number(e.target.value) })}
                                    className={cx(inputCls, "tabular-nums")}
                                />
                            ) : (
                                <input
                                    type="number"
                                    value={value.lateFeeAmount}
                                    onChange={(e) => set({ lateFeeAmount: Number(e.target.value) })}
                                    className="w-full h-11 px-4 bg-bad-tint border-2 border-bad-tint rounded-xl text-[13px] font-semibold text-bad"
                                />
                            )}
                        </div>
                    )}
                </div>

                {/* Waive arrear surcharge */}
                <div className={sectionClass}>
                    {sectionTitle(
                        <Info className="h-4 w-4 text-ok" />,
                        "Arrear Late-Payment Surcharge",
                    )}
                    {choice("Arrear late-payment surcharge", value.waiveSurcharge, (waive) => set({ waiveSurcharge: waive }), ["Charge", "Waive"], ["text-ok", "text-ok"])}
                    <p className={hintClass}>
                        {value.waiveSurcharge
                            ? "Every Rs. 1,000 late-payment surcharge on the arrears is forgiven on this voucher."
                            : "Arrear months keep their Rs. 1,000 late-payment surcharge."}
                    </p>
                </div>

                {showNotifyHoldToggles && (
                    <>
                        <div className={sectionClass}>
                            {sectionTitle(
                                <Bell className="h-4 w-4 text-brand" />,
                                "Parent Notification",
                            )}
                            {choice(
                                "Parent notification",
                                !value.sendNotification,
                                (quiet) => set({ sendNotification: !quiet }),
                                ["Notify Now", "Don't Notify"],
                                ["text-brand", "text-ink-3"],
                                value.holdForRelease,
                            )}
                        </div>

                        <div className={sectionClass}>
                            {sectionTitle(
                                <Lock className="h-4 w-4 text-warn" />,
                                "Hold for Release",
                            )}
                            {choice("Hold for release", value.holdForRelease, (hold) => set({ holdForRelease: hold }), ["Release Now", "Hold"], ["text-ok", "text-warn"])}
                            <p className={hintClass}>
                                {value.holdForRelease
                                    ? "Created in the system but invisible to parents until an admin releases it."
                                    : "Visible to parents immediately after generation."}
                            </p>
                        </div>
                    </>
                )}

                {!doNotIssue && (
                    <label className={full ? "col-span-full flex cursor-pointer items-start gap-2.5 border-t border-line pt-4" : "flex items-start gap-3 rounded-xl border border-line bg-fill p-3 cursor-pointer"}>
                        <input
                            type="checkbox"
                            className="mt-0.5 h-4 w-4 shrink-0 accent-brand"
                            checked={value.markRevised}
                            onChange={(e) => set({ markRevised: e.target.checked })}
                            disabled={disabled}
                        />
                        <span className="text-[12px] leading-snug text-ink-2">
                            <span className="font-semibold text-ink">Mark as REVISED.</span>{" "}
                            Prints a diagonal REVISED stamp on this voucher and every reprint, to show it replaces an earlier one.
                            {showBalanceDisposition && " A balance voucher that is PAY IMMEDIATELY always gets it."}
                        </span>
                    </label>
                )}

                {showReprintFee && (
                    <div className="space-y-3">
                        {sectionTitle(
                            <Printer className="h-4 w-4 text-ink-3" />,
                            "Reprint Fee",
                        )}
                        <label className="flex items-center gap-2 cursor-pointer select-none">
                            <input
                                type="checkbox"
                                checked={value.applyReprintFee}
                                disabled={doNotIssue}
                                onChange={(e) =>
                                    set({
                                        applyReprintFee: e.target.checked,
                                        reprintFeeAmount: value.reprintFeeAmount || 100,
                                    })
                                }
                                className="h-4 w-4 rounded border-line-strong text-brand focus:ring-brand/20 cursor-pointer"
                            />
                            <span className="text-[11px] font-semibold text-ink-2">
                                Add reprint fee
                            </span>
                        </label>
                        {value.applyReprintFee && !doNotIssue && (
                            <div className="space-y-1.5">
                                <label className="text-[12px] font-semibold text-ink-3 ml-0.5">
                                    Amount (PKR)
                                </label>
                                <input
                                    type="number"
                                    value={value.reprintFeeAmount}
                                    onChange={(e) => set({ reprintFeeAmount: Number(e.target.value) })}
                                    className="w-40 h-11 px-4 bg-sunken border border-line rounded-xl text-[13px] font-semibold text-ink-2"
                                    placeholder="100"
                                />
                            </div>
                        )}
                    </div>
                )}
            </div>

            {children}
        </div>
    );
}
