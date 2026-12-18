"use client";

// Home's alerts: post-dated cheques due, fee benefits ending, and students
// flagged for promotion. Each source is a hook so the page can show its figure
// in a tile and its rows in a panel from one request.
import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Check, ExternalLink, Loader2 } from "lucide-react";
import toast from "react-hot-toast";
import { Panel, Status, Tag, buttonCls } from "@/components/ui";
import api from "@/lib/api";
import { benefitLabel } from "@/lib/student-benefits";

type Feed<T> = { data: T; done: boolean; failed: boolean };

/**
 * Runs `load` once `enabled` turns true. `loading` stays false while disabled,
 * so nothing waits on a call that never runs. A failed call keeps `initial`.
 */
function useFeed<T>(enabled: boolean, initial: T, load: () => Promise<T>) {
    const [feed, setFeed] = useState<Feed<T>>({ data: initial, done: false, failed: false });
    useEffect(() => {
        if (!enabled) return;
        let live = true;
        load()
            .then((data) => {
                if (live) setFeed({ data, done: true, failed: false });
            })
            .catch(() => {
                if (live) setFeed((prev) => ({ ...prev, done: true, failed: true }));
            });
        return () => {
            live = false;
        };
        // `load` is a fresh closure each render; the call depends only on `enabled`.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [enabled]);
    return { feed, setFeed, loading: enabled && !feed.done };
}

// ── Post-dated cheques ────────────────────────────────────────────────────────

/** How many post-dated cheques are due for cashing. Ask only with the tile: without it the endpoint refuses. */
export function useChequesDue(enabled: boolean) {
    const { feed, loading } = useFeed(enabled, 0, () => api.get("/v1/postdated-cheques/alerts").then((res) => Number(res.data?.data?.count ?? 0)));
    return { count: feed.data, loading, failed: feed.failed };
}

export function ChequesDuePanel({ count }: { count: number }) {
    if (count === 0) return null;
    return (
        <Panel className="overflow-hidden">
            <Link href="/postdated-cheques" className="group flex items-center justify-between gap-3 px-4 py-3 transition-colors duration-100 hover:bg-sunken">
                <Status tone="warn">
                    <span className="font-medium text-ink">
                        {count} post-dated cheque{count > 1 ? "s" : ""} due for cashing
                    </span>
                </Status>
                <span className="flex items-center gap-1 text-[13px] font-semibold text-brand">
                    Review <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                </span>
            </Link>
        </Panel>
    );
}

// ── Fee benefits ending ───────────────────────────────────────────────────────

export interface FeeBenefitAlert {
    student_id: number;
    student_name: string | null;
    current_class: string | null;
    benefit_type: string;
    /** TAFSD-455: full name, e.g. "Sehm-e-Sadaat". */
    benefit_label?: string;
    until: string;
    remind_from?: string | null;
    reason: string | null;
    days_remaining: number;
}

export function useFeeBenefitAlerts(enabled: boolean) {
    const { feed, loading } = useFeed<FeeBenefitAlert[]>(enabled, [], () =>
        api.get("/v1/students/fee-benefit-expiry-alerts", { params: { within_days: 14 } }).then((res) => res.data?.data ?? []),
    );
    return { alerts: feed.data, loading, failed: feed.failed };
}

export function FeeBenefitsPanel({ alerts }: { alerts: FeeBenefitAlert[] }) {
    if (alerts.length === 0) return null;
    return (
        <Panel className="overflow-hidden">
            <h2 className="border-b border-line px-4 py-3 text-[15px] font-semibold text-ink">
                Fee benefits to renew <span className="font-normal tabular-nums text-ink-3">{alerts.length}</span>
            </h2>
            <ul className="-mb-px">
                {alerts.slice(0, 6).map((n) => {
                    const overdue = n.days_remaining < 0;
                    const today = n.days_remaining === 0;
                    const when = overdue ? `${Math.abs(n.days_remaining)}d overdue` : today ? "Ends today" : `${n.days_remaining}d left`;
                    // TAFSD-452/455: full words, never FE, Comp, SES or SEI.
                    const badge = n.benefit_label ?? benefitLabel(n.benefit_type);
                    return (
                        <li key={`${n.student_id}-${n.benefit_type}-${n.until}`} className="border-b border-line">
                            <Link href={`/studentwise-fees?cc=${n.student_id}`} className="flex items-center gap-3 px-4 py-2.5 transition-colors duration-100 hover:bg-sunken">
                                <span className="min-w-0 flex-1">
                                    <span className="block truncate text-[13px] font-medium text-ink">{n.student_name || `CC ${n.student_id}`}</span>
                                    <span className="block truncate text-[12px] tabular-nums text-ink-3">
                                        CC #{n.student_id}
                                        {n.current_class ? ` · ${n.current_class}` : ""} · until {n.until}
                                    </span>
                                </span>
                                <Tag>{badge}</Tag>
                                <span className="w-24 shrink-0 text-right">
                                    <Status tone={overdue ? "bad" : today ? "warn" : "muted"}>{when}</Status>
                                </span>
                            </Link>
                        </li>
                    );
                })}
            </ul>
            {alerts.length > 6 && <p className="border-t border-line px-4 py-2 text-[12px] text-ink-3">+{alerts.length - 6} more</p>}
        </Panel>
    );
}

// ── Students flagged for promotion ────────────────────────────────────────────

export interface FlagNotification {
    id: number;
    student_id: number;
    student_name: string;
    current_class: string;
    flag: string;
    reminder_date: string;
}

export function useStudentFlags(enabled: boolean) {
    const { feed, setFeed, loading } = useFeed<FlagNotification[]>(enabled, [], () => api.get("/v1/student-flags/all/notifications").then((res) => res.data?.data ?? []));
    const [processing, setProcessing] = useState<number | null>(null);

    const markDone = async (n: FlagNotification) => {
        setProcessing(n.id);
        try {
            await api.patch(`/v1/student-flags/${n.student_id}/${n.flag}/done`);
            toast.success("Marked as done");
            setFeed((prev) => ({ ...prev, data: prev.data.filter((f) => f.id !== n.id) }));
        } catch {
            toast.error("Failed to update");
        } finally {
            setProcessing(null);
        }
    };

    return { flags: feed.data, loading, failed: feed.failed, processing, markDone };
}

export function PromotionsPanel({ flags, processing, onDone }: { flags: FlagNotification[]; processing: number | null; onDone: (n: FlagNotification) => void }) {
    if (flags.length === 0) return null;
    return (
        <Panel className="overflow-hidden">
            <h2 className="border-b border-line px-4 py-3 text-[15px] font-semibold text-ink">
                Pending promotions <span className="font-normal tabular-nums text-ink-3">{flags.length}</span>
            </h2>
            <ul className="-mb-px">
                {flags.slice(0, 5).map((n) => (
                    <li key={n.id} className="flex items-center gap-3 border-b border-line px-4 py-2.5">
                        <span className="min-w-0 flex-1">
                            <span className="block truncate text-[13px] font-medium text-ink">{n.student_name}</span>
                            <span className="block truncate text-[12px] tabular-nums text-ink-3">
                                CC #{n.student_id} · {n.current_class}
                            </span>
                        </span>
                        <button type="button" onClick={() => onDone(n)} disabled={processing === n.id} title="Mark this flag as done" className={buttonCls("secondary", "sm")}>
                            {processing === n.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Check className="h-3.5 w-3.5" aria-hidden />}
                            Done
                        </button>
                        <a
                            href={`/identity/register?cc=${n.student_id}`}
                            aria-label={`Open ${n.student_name}`}
                            title="Open the student"
                            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-ink-2 transition-colors duration-100 hover:bg-fill hover:text-ink"
                        >
                            <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                        </a>
                    </li>
                ))}
            </ul>
            {flags.length > 5 && <p className="border-t border-line px-4 py-2 text-[12px] text-ink-3">+{flags.length - 5} more in the bell menu</p>}
        </Panel>
    );
}
