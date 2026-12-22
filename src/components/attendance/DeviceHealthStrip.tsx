"use client";

import { useEffect, useState } from "react";
import { Panel, Status, type Tone } from "@/components/ui";
import { attendanceService, type DeviceHealth, type DeviceHealthState } from "@/lib/attendance.service";
import { formatServerTime } from "@/lib/zk-time";

const REFRESH_MS = 60_000;

const STATE_META: Record<DeviceHealthState, { tone: Tone; label: string }> = {
    ok: { tone: "ok", label: "Healthy" },
    warn: { tone: "warn", label: "Quiet" },
    alert: { tone: "warn", label: "Concerning" },
    critical: { tone: "bad", label: "Offline" },
    off_hours: { tone: "muted", label: "Not expected" },
    never: { tone: "bad", label: "Never seen" },
};

const REASON_LABEL = { sunday: "Sunday", saturday: "Saturday", after_hours: "after hours" } as const;

function ago(min: number | null): string {
    if (min === null) return "no contact yet";
    if (min < 1) return "just now";
    if (min < 60) return `${min}m ago`;
    if (min < 24 * 60) return `${Math.floor(min / 60)}h ${min % 60}m ago`;
    return `${Math.floor(min / (24 * 60))}d ago`;
}

export type DeviceHealthFeed = { devices: DeviceHealth[] | null; failed: boolean };

/** Device health, refreshed every minute while `enabled`. */
export function useDeviceHealth(enabled = true): DeviceHealthFeed {
    const [devices, setDevices] = useState<DeviceHealth[] | null>(null);
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        if (!enabled) return;
        let cancelled = false;
        const load = async () => {
            try {
                const data = await attendanceService.getDeviceHealth();
                if (!cancelled) {
                    setDevices(data);
                    setFailed(false);
                }
            } catch {
                if (!cancelled) setFailed(true);
            }
        };
        load();
        const id = setInterval(load, REFRESH_MS);
        return () => {
            cancelled = true;
            clearInterval(id);
        };
    }, [enabled]);

    return { devices: enabled ? devices : null, failed: enabled && failed };
}

/** A device doing what it should right now: healthy, or not expected to punch. */
const isFine = (d: DeviceHealth) => d.state === "ok" || d.state === "off_hours";

/** Devices doing what they should right now (healthy, or not expected to punch) against the rest. */
export function deviceHealthSummary(devices: DeviceHealth[]) {
    const fine = devices.filter(isFine).length;
    return { total: devices.length, fine, issues: devices.length - fine };
}

/** The devices that need a look, each with its status tone, its word ("Offline") and when it was last heard from ("3h 10m ago"). */
export function devicesNeedingALook(devices: DeviceHealth[]) {
    return devices.filter((d) => !isFine(d)).map((d) => ({ device: d, tone: STATE_META[d.state].tone, label: STATE_META[d.state].label, ago: ago(d.minutes_since) }));
}

/**
 * One row per attendance device with its state. Pass `feed` when the page
 * already polls (Home shows the same figures in a tile); without it the strip
 * polls on its own.
 */
export function DeviceHealthStrip({ feed }: { feed?: DeviceHealthFeed }) {
    return feed ? <DeviceHealthPanel {...feed} /> : <LiveDeviceHealth />;
}

function LiveDeviceHealth() {
    const feed = useDeviceHealth();
    return <DeviceHealthPanel {...feed} />;
}

function DeviceHealthPanel({ devices, failed }: DeviceHealthFeed) {
    // Hidden until there is something to show; also stays hidden for users the
    // endpoint rejects (no attendance permission) instead of showing an error.
    if (!devices?.length) return null;
    const { total, fine } = deviceHealthSummary(devices);

    return (
        <Panel className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
                <h2 className="text-[15px] font-semibold text-ink">Device health</h2>
                {failed ? (
                    <span className="text-[12px] text-bad">Couldn&apos;t refresh. Showing last known.</span>
                ) : (
                    <span className="text-[12px] tabular-nums text-ink-3">
                        {fine} of {total} as expected
                    </span>
                )}
            </div>
            <ul className="-mb-px">
                {devices.map((d) => {
                    const st = STATE_META[d.state];
                    const detail = d.state === "off_hours" && d.not_expected_reason ? `Not expected (${REASON_LABEL[d.not_expected_reason]})` : `${st.label} · ${ago(d.minutes_since)}`;
                    return (
                        <li
                            key={d.sn}
                            title={`${d.name} (${d.sn})\nLast contact: ${formatServerTime(d.last_contact_at)}`}
                            className="flex items-center justify-between gap-3 border-b border-line px-4 py-2.5"
                        >
                            <span className="min-w-0 truncate text-[13px] font-medium text-ink">{d.name}</span>
                            <Status tone={st.tone}>{detail}</Status>
                        </li>
                    );
                })}
            </ul>
        </Panel>
    );
}
