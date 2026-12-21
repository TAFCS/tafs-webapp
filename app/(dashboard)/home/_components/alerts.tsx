"use client";

// Home's "Needs you today": devices that need a look, post-dated cheques due,
// fee benefits ending and students flagged for promotion, in one card grouped
// by kind. Each source is a hook so the page shows its figure in a tile and its
// rows here from one request.
import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, BadgePercent, Banknote, Check, CheckCircle2, ExternalLink, Fingerprint, GraduationCap, Loader2, type LucideIcon } from "lucide-react";
import toast from "react-hot-toast";
import { Panel, Status, Tag, buttonCls, cx } from "@/components/ui";
import { devicesNeedingALook, type DeviceHealthFeed } from "@/components/attendance/DeviceHealthStrip";
import { SkeletonRows } from "./activity";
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

// ── Needs you today ───────────────────────────────────────────────────────────

/** Rows shown per group before "Show all". */
const FIRST = 3;

/** A count beside a heading: a quiet grey capsule, so orange stays for the page's one main action. */
function Count({ n }: { n: number }) {
    return <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-fill px-1.5 text-[12px] font-semibold tabular-nums text-ink-2">{n}</span>;
}

/**
 * One kind of thing to do: an icon tile, its name, count and note, one link,
 * and its first rows. Rows and "Show all" line up under the name, not the icon.
 */
function Group({
    icon: Icon,
    title,
    count,
    note,
    link,
    rows,
}: {
    icon: LucideIcon;
    title: string;
    count: number;
    note?: string;
    link?: { href: string; label: string };
    rows?: ReactNode[];
}) {
    const [all, setAll] = useState(false);
    const shown = rows ? (all ? rows : rows.slice(0, FIRST)) : [];
    return (
        <section className="px-4 py-3.5">
            <div className="flex items-center gap-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-brand-tint text-brand">
                    <Icon className="h-4 w-4" aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                    <h3 className="flex items-center gap-2 text-[14px] font-semibold text-ink">
                        <span className="truncate">{title}</span>
                        <Count n={count} />
                    </h3>
                    {note && <p className="text-[12px] text-ink-3 sm:truncate">{note}</p>}
                </div>
                {link && (
                    <Link href={link.href} className="inline-flex shrink-0 items-center gap-1 text-[13px] font-semibold text-brand hover:underline">
                        {link.label}
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                    </Link>
                )}
            </div>
            {shown.length > 0 && <ul className="ml-11 mt-2 divide-y divide-line border-t border-line">{shown}</ul>}
            {rows && rows.length > FIRST && (
                <button type="button" onClick={() => setAll((v) => !v)} className="ml-11 mt-2 text-[12px] font-semibold text-brand hover:underline">
                    {all ? "Show fewer" : `Show all ${rows.length}`}
                </button>
            )}
        </section>
    );
}

const rowCls = "flex min-h-11 items-center gap-3 py-2";
const subCls = "block truncate text-[12px] tabular-nums text-ink-3";

/**
 * Everything waiting on the person, in one card. A source the role doesn't
 * see is left out (pass undefined); one that failed to load is named at the
 * foot so an empty card never claims "all clear" falsely.
 */
export function NeedsYouPanel({
    devices,
    cheques,
    benefits,
    promotions,
}: {
    devices?: DeviceHealthFeed;
    cheques?: ReturnType<typeof useChequesDue>;
    benefits?: ReturnType<typeof useFeeBenefitAlerts>;
    promotions?: ReturnType<typeof useStudentFlags>;
}) {
    const quiet = devices?.devices ? devicesNeedingALook(devices.devices) : [];
    const loading = (devices && devices.devices === null && !devices.failed) || cheques?.loading || benefits?.loading || promotions?.loading;
    const failed = [devices?.failed && "devices", cheques?.failed && "cheques", benefits?.failed && "fee benefits", promotions?.failed && "promotions"].filter(Boolean) as string[];

    const groups: ReactNode[] = [];
    if (quiet.length > 0) {
        groups.push(
            <Group
                key="devices"
                icon={Fingerprint}
                title="Devices to check"
                count={quiet.length}
                note="Not reporting when they should be"
                link={{ href: "/dashboard?module=attendance", label: "Attendance" }}
                rows={quiet.map(({ device: d, tone, label, ago }) => (
                    // On phones the status and time drop under the name, so the name keeps its width.
                    <li key={d.sn} className={cx(rowCls, "flex-wrap gap-y-0.5 sm:flex-nowrap")}>
                        <span className="min-w-0 flex-1 basis-full truncate text-[13px] sm:basis-0">
                            <span className="font-medium text-ink">{d.name}</span>
                            <span className="text-ink-3"> · {d.campus_code}</span>
                        </span>
                        <Status tone={tone}>{label}</Status>
                        <span className="shrink-0 text-[12px] tabular-nums text-ink-3 sm:w-24 sm:text-right">{ago}</span>
                    </li>
                ))}
            />,
        );
    }
    if (cheques && cheques.count > 0) {
        groups.push(
            <Group
                key="cheques"
                icon={Banknote}
                title={`Post-dated cheque${cheques.count === 1 ? "" : "s"} due`}
                count={cheques.count}
                note="Due for cashing"
                link={{ href: "/postdated-cheques", label: "Review" }}
            />,
        );
    }
    if (benefits && benefits.alerts.length > 0) {
        const overdue = benefits.alerts.filter((a) => a.days_remaining < 0).length;
        groups.push(
            <Group
                key="benefits"
                icon={BadgePercent}
                title="Fee benefits to renew"
                count={benefits.alerts.length}
                note={overdue > 0 ? `${overdue} already ended` : "Ending within 14 days"}
                rows={benefits.alerts.map((n) => {
                    const ended = n.days_remaining < 0;
                    const today = n.days_remaining === 0;
                    const when = ended ? `${Math.abs(n.days_remaining)}d overdue` : today ? "Ends today" : `${n.days_remaining}d left`;
                    // TAFSD-452/455: full words, never FE, Comp, SES or SEI.
                    const badge = n.benefit_label ?? benefitLabel(n.benefit_type);
                    return (
                        <li key={`${n.student_id}-${n.benefit_type}-${n.until}`}>
                            {/* On phones the benefit and its status drop under the name. */}
                            <Link href={`/studentwise-fees?cc=${n.student_id}`} className={cx(rowCls, "group flex-wrap gap-y-1 sm:flex-nowrap")}>
                                <span className="min-w-0 flex-1 basis-full sm:basis-0">
                                    <span className="block truncate text-[13px] font-medium text-ink group-hover:text-brand">{n.student_name || `C.C. # ${n.student_id}`}</span>
                                    <span className={subCls}>
                                        C.C. # {n.student_id}
                                        {n.current_class ? ` · ${n.current_class}` : ""} · until {n.until}
                                    </span>
                                </span>
                                <Tag>{badge}</Tag>
                                <span className="shrink-0 sm:w-24 sm:text-right">
                                    <Status tone={ended ? "bad" : today ? "warn" : "muted"}>{when}</Status>
                                </span>
                            </Link>
                        </li>
                    );
                })}
            />,
        );
    }
    if (promotions && promotions.flags.length > 0) {
        groups.push(
            <Group
                key="promotions"
                icon={GraduationCap}
                title="Students to promote"
                count={promotions.flags.length}
                note="Flagged for promotion"
                rows={promotions.flags.map((n) => (
                    <li key={n.id} className={rowCls}>
                        <span className="min-w-0 flex-1">
                            <span className="block truncate text-[13px] font-medium text-ink">{n.student_name}</span>
                            <span className={subCls}>
                                C.C. # {n.student_id} · {n.current_class}
                            </span>
                        </span>
                        <button type="button" onClick={() => promotions.markDone(n)} disabled={promotions.processing === n.id} title="Mark this flag as done" className={buttonCls("secondary", "sm")}>
                            {promotions.processing === n.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Check className="h-3.5 w-3.5" aria-hidden />}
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
            />,
        );
    }

    const total = quiet.length + (cheques?.count ?? 0) + (benefits?.alerts.length ?? 0) + (promotions?.flags.length ?? 0);

    return (
        <Panel className="overflow-hidden">
            <div className="flex min-h-12 items-center gap-2 border-b border-line px-4 py-2.5">
                <h2 className="text-[15px] font-semibold text-ink">Needs you today</h2>
                {/* With one kind of thing, its own count says it; the total only helps across several. */}
                {groups.length > 1 && <Count n={total} />}
            </div>
            {groups.length > 0 ? (
                <div className="divide-y divide-line">{groups}</div>
            ) : loading ? (
                <SkeletonRows count={3} />
            ) : (
                <div className="flex items-center gap-3 px-4 py-6">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-ok-tint text-ok">
                        <CheckCircle2 className="h-[18px] w-[18px]" aria-hidden />
                    </span>
                    <div>
                        <p className="text-[14px] font-semibold text-ink">{failed.length > 0 ? "Nothing else needs you" : "All clear"}</p>
                        <p className="text-[12px] text-ink-3">{failed.length > 0 ? "Everything that loaded is clear." : "Nothing is waiting on you right now."}</p>
                    </div>
                </div>
            )}
            {failed.length > 0 && <p className="border-t border-line bg-sunken px-4 py-2 text-[12px] text-ink-2">Couldn&apos;t load {failed.join(", ")}. Reload to try again.</p>}
        </Panel>
    );
}
