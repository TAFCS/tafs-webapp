"use client";

import type { ReactNode } from "react";
import { Lock, Smartphone } from "lucide-react";
import { Status, Tag } from "@/components/ui";
import type { AccessCatalogTile } from "@/lib/nav-config";

/**
 * Staff App tabs that no tile controls, listed so the section describes the
 * whole app and nobody goes hunting for a toggle that does not exist.
 * Mirrors tafs-staff-app employee_main_shell.dart `_buildTabs`.
 */
const UNGATED_TABS: { label: string; rule: string }[] = [
    { label: "Home", rule: "Every staff login" },
    { label: "Profile", rule: "Every login linked to an employee profile" },
    { label: "Tickets", rule: "Follows Communications → Support Tickets above" },
    { label: "Notices", rule: "Super admins only" },
    { label: "Admissions", rule: "Super admins only" },
];

interface Props {
    tiles: AccessCatalogTile[];
    renderTileRow: (tile: AccessCatalogTile) => ReactNode;
    /** The system pack that carries these tabs for every employee. */
    packName?: string;
    /** Whether that pack is (in the draft) assigned to this person. */
    packAssigned: boolean;
    /**
     * Set when this person's role baseline already carries some of these tabs'
     * keys (e.g. "EMPLOYEE"). A tile deny cannot beat a role baseline, so the
     * section must not promise that denying hides the tab.
     */
    roleGrantingTabs?: string;
}

/**
 * The TAFS Staff App's permission-gated tabs, drawn apart from the web tiles.
 *
 * They are ordinary access tiles underneath — granted, packed and denied the
 * same way — but "Payroll" here is one's own payslips and "Payroll" in HR is
 * everyone's salaries, so they must never sit in the same list.
 */
export function StaffAppAccessSection({ tiles, renderTileRow, packName, packAssigned, roleGrantingTabs }: Props) {
    return (
        <section className="overflow-hidden rounded-xl border border-line">
            <header className="flex items-center gap-3 px-4 py-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-brand-tint text-brand">
                    <Smartphone className="h-4 w-4" aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 text-[14px] font-semibold text-ink">
                        TAFS Staff App <Tag tone="brand">Mobile tabs</Tag>
                    </p>
                    <p className="text-[12px] text-ink-3">What this person sees in the mobile app.</p>
                </div>
            </header>

            {packName && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line bg-sunken px-4 py-2.5 text-[12px] text-ink-2">
                    <span>
                        Every employee gets these through the <span className="font-semibold text-ink">{packName}</span> pack
                    </span>
                    <Status tone={packAssigned ? "ok" : "warn"}>{packAssigned ? "Assigned" : "Not assigned"}</Status>
                    <span className="basis-full text-ink-3">
                        {roleGrantingTabs
                            ? "Tabs marked “via Role” cannot be hidden with a deny: the role grants them regardless."
                            : "Deny a tab below to hide it from just this person."}
                    </span>
                </div>
            )}

            <ul className="divide-y divide-line border-t border-line">{tiles.map(renderTileRow)}</ul>

            <div className="border-t border-line px-4 py-3">
                <p className="mb-1.5 text-[12px] font-medium text-ink-3">Not controlled here</p>
                <ul className="grid gap-x-4 gap-y-1 sm:grid-cols-2">
                    {UNGATED_TABS.map((tab) => (
                        // On phones the rule wraps instead of being cut off; there is no hover to read it.
                        <li key={tab.label} className="flex min-w-0 items-start gap-1.5 text-[12px] sm:items-center">
                            <Lock className="mt-[3px] h-3 w-3 shrink-0 text-ink-3 sm:mt-0" aria-hidden />
                            <span className="shrink-0 font-medium text-ink-2">{tab.label}</span>
                            <span className="min-w-0 text-ink-3 sm:truncate">{tab.rule}</span>
                        </li>
                    ))}
                </ul>
            </div>
        </section>
    );
}
