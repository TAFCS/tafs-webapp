"use client";

// The voucher as parents get it, drawn in HTML. The real app renders this as
// a PDF on the server; the layout here follows the same blocks.
import { cx } from "../_components/ui";
import { BANKS, campusById, classById, fmtDate, fmtMoney, type Student } from "./fixtures";

export type DocLine = { label: string; amount: number; muted?: boolean };

export function VoucherDoc({
    id,
    student,
    feeDate,
    issueDate,
    dueDate,
    validity,
    bankId,
    lines,
    arrears = [],
    lateFee = 0,
    revised,
    paid,
    held,
}: {
    id: number | string;
    student: Student;
    feeDate: string;
    issueDate: string;
    dueDate: string;
    validity: string;
    bankId: number;
    lines: DocLine[];
    arrears?: DocLine[];
    lateFee?: number;
    revised?: boolean;
    paid?: boolean;
    held?: boolean;
}) {
    const bank = BANKS.find((b) => b.id === bankId) ?? BANKS[0];
    const total = [...lines, ...arrears].reduce((s, l) => s + l.amount, 0);
    return (
        <div className="relative overflow-hidden rounded-md border border-line-strong bg-canvas text-ink">
            <div className="flex items-center justify-between bg-brand px-4 py-3 text-white">
                <div className="flex items-center gap-2">
                    <span className="flex h-7 w-7 items-center justify-center rounded-md bg-white text-[13px] font-semibold text-brand">T</span>
                    <div className="leading-tight">
                        <p className="text-[14px] font-semibold">TAFSync</p>
                        <p className="text-[11px] text-on-brand">Fee voucher · parent copy</p>
                    </div>
                </div>
                <p className="font-mono text-[13px]">VCH-{id}</p>
            </div>
            <div className="grid grid-cols-2 gap-x-4 gap-y-2 border-b border-line px-4 py-3 text-[12px]">
                {[
                    ["Student", student.name],
                    ["C.C. / G.R.", `${student.cc} / ${student.gr}`],
                    ["Class", `${classById(student.class_id)?.description} ${student.section}`],
                    ["Campus", campusById(student.campus_id)?.name],
                    ["Fee date", fmtDate(feeDate)],
                    ["Issued", fmtDate(issueDate)],
                ].map(([k, v]) => (
                    <div key={k as string}>
                        <p className="text-[11px] text-ink-3">{k}</p>
                        <p className="font-medium">{v}</p>
                    </div>
                ))}
            </div>
            <table className="w-full text-[12px]">
                <tbody>
                    {lines.map((l) => (
                        <tr key={l.label} className="border-b border-line">
                            <td className={cx("px-4 py-1.5", l.muted && "text-ink-3")}>{l.label}</td>
                            <td className="px-4 py-1.5 text-right font-mono tabular-nums">{fmtMoney(l.amount)}</td>
                        </tr>
                    ))}
                    {arrears.length > 0 && (
                        <tr className="border-b border-line bg-warn-tint">
                            <td className="px-4 py-1.5">Arrears ({arrears.map((a) => a.label).join(", ")})</td>
                            <td className="px-4 py-1.5 text-right font-mono tabular-nums">{fmtMoney(arrears.reduce((s, a) => s + a.amount, 0))}</td>
                        </tr>
                    )}
                    <tr className="bg-sunken font-semibold">
                        <td className="px-4 py-2">Payable by {fmtDate(dueDate)}</td>
                        <td className="px-4 py-2 text-right font-mono tabular-nums">Rs {fmtMoney(total)}</td>
                    </tr>
                    {lateFee > 0 && (
                        <tr>
                            <td className="px-4 py-1.5 text-ink-2">After due date, until {fmtDate(validity)}</td>
                            <td className="px-4 py-1.5 text-right font-mono tabular-nums text-ink-2">Rs {fmtMoney(total + lateFee)}</td>
                        </tr>
                    )}
                </tbody>
            </table>
            <p className="border-t border-line px-4 py-2 text-[11px] text-ink-3">
                Pay at any {bank.bank_name} branch · {bank.account_title} · A/C {bank.account_number}. Not valid after {fmtDate(validity)}.
            </p>
            {held && <p className="border-t border-line bg-warn-tint px-4 py-1.5 text-[11px] text-warn">Held: parents cannot see this voucher until it is released.</p>}
            {revised && (
                <span className="pointer-events-none absolute right-6 top-24 -rotate-12 rounded border-2 border-highlight px-3 py-1 text-[18px] font-semibold tracking-[0.2em] text-highlight-ink opacity-90">
                    REVISED
                </span>
            )}
            {paid && (
                <span className="pointer-events-none absolute right-6 top-24 -rotate-12 rounded border-2 border-ok px-3 py-1 text-[18px] font-semibold tracking-[0.2em] text-ok opacity-90">
                    PAID
                </span>
            )}
        </div>
    );
}
