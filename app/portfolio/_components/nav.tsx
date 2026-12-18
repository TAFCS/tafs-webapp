"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CASES } from "../_data/cases";
import { cx } from "./ui";

/** The site's tab bar: Overview plus one tab per case study. */
export function CaseTabs() {
    const pathname = usePathname();
    const items = [{ href: "/portfolio", label: "Overview" }, ...CASES.map((c) => ({ href: `/portfolio/${c.slug}`, label: c.title }))];

    return (
        <nav aria-label="Case studies" className="border-b border-line bg-canvas">
            <div className="mx-auto flex max-w-[1200px] gap-6 overflow-x-auto px-4 md:px-8">
                {items.map((it) => {
                    const on = pathname === it.href;
                    return (
                        <Link
                            key={it.href}
                            href={it.href}
                            aria-current={on ? "page" : undefined}
                            className={cx(
                                "-mb-px flex h-12 shrink-0 items-center border-b-2 text-[14px] font-medium transition-colors duration-100",
                                on ? "border-highlight text-brand-ink" : "border-transparent text-ink-3 hover:text-ink",
                            )}
                        >
                            {it.label}
                        </Link>
                    );
                })}
                <Link href="/portfolio/erp/home" className="ml-auto flex h-12 shrink-0 items-center gap-1.5 text-[14px] font-medium text-brand hover:text-brand-ink">
                    Open the mini ERP →
                </Link>
            </div>
        </nav>
    );
}
