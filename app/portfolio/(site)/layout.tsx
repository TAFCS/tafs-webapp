import Link from "next/link";
import { CaseTabs } from "../_components/nav";
import { PROFILE } from "../_data/cases";

// The case-study site: header, case tabs, footer. The mini ERP under
// /portfolio/erp has its own full-screen shell instead.
export default function PortfolioSiteLayout({ children }: { children: React.ReactNode }) {
    return (
        <div className="min-h-screen">
            <header>
                <div className="border-b border-line bg-canvas">
                    <div className="mx-auto flex h-16 max-w-[1200px] items-center justify-between gap-4 px-4 md:px-8">
                        <Link href="/portfolio" className="flex items-center gap-3">
                            <span className="flex h-8 w-8 items-center justify-center rounded-md bg-brand text-[12px] font-semibold text-white">
                                {PROFILE.initials}
                            </span>
                            <span className="leading-tight">
                                <span className="block text-[14px] font-semibold text-ink">{PROFILE.name}</span>
                                <span className="block text-[12px] text-ink-3">{PROFILE.role} · TAFSync</span>
                            </span>
                        </Link>
                        <div className="flex items-center gap-5 text-[13px]">
                            {PROFILE.links.map((l) => (
                                <a key={l.href} href={l.href} className="font-medium text-ink-2 hover:text-brand" target="_blank" rel="noreferrer">
                                    {l.label}
                                </a>
                            ))}
                            <span className="hidden items-center gap-2 rounded-md border border-line px-2.5 py-1 text-[12px] text-ink-2 sm:inline-flex">
                                <span className="h-1.5 w-1.5 rounded-full bg-highlight" aria-hidden />
                                Demo data only
                            </span>
                        </div>
                    </div>
                </div>
            </header>
            <div className="sticky top-0 z-30">
                <CaseTabs />
            </div>

            <main>{children}</main>

            <footer className="bg-brand-ink">
                <div className="mx-auto flex max-w-[1200px] flex-col gap-2 px-4 py-10 text-[13px] text-on-brand md:flex-row md:items-center md:justify-between md:px-8">
                    <span className="flex items-center gap-3">
                        <span className="flex h-7 w-7 items-center justify-center rounded-md bg-brand text-[11px] font-semibold text-white">
                            {PROFILE.initials}
                        </span>
                        <span className="text-white">{PROFILE.name}</span>
                    </span>
                    <span>Every name, amount and record on this site is made up. No school data is loaded.</span>
                </div>
            </footer>
        </div>
    );
}
