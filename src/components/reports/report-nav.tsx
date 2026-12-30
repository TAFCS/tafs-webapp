"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Select, pillCls } from "@/components/ui";

type ReportLink = { id: string; label: string; href: string };

export function ReportNav({
    label,
    tabs,
    active,
    onPick,
    activeLinksBack,
}: {
    label: string;
    tabs: ReportLink[];
    active: string;
    onPick?: (id: string) => boolean;
    /** The active report is showing another of its views: its pill goes back to the report. */
    activeLinksBack?: boolean;
}) {
    const router = useRouter();
    return (
        <nav aria-label={label}>
            <Select
                className="sm:hidden"
                aria-label={label}
                value={active}
                onChange={(id) => {
                    const next = tabs.find((tab) => tab.id === id);
                    if (next && !onPick?.(id)) router.push(next.href);
                }}
            >
                {!tabs.some((tab) => tab.id === active) && <option value="">Choose a report</option>}
                {tabs.map((tab) => (
                    <option key={tab.id} value={tab.id}>
                        {tab.label}
                    </option>
                ))}
            </Select>
            <div className="hidden flex-wrap gap-2 sm:flex">
                {tabs.map((tab) => (
                    <Link
                        key={tab.id}
                        href={tab.href}
                        scroll={false}
                        aria-current={active === tab.id ? "page" : undefined}
                        className={pillCls(active === tab.id)}
                        onClick={(event) => {
                            if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
                            if ((active === tab.id && !activeLinksBack) || onPick?.(tab.id)) event.preventDefault();
                        }}
                    >
                        {tab.label}
                    </Link>
                ))}
            </div>
        </nav>
    );
}
