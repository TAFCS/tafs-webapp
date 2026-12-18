import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Eyebrow } from "../_components/ui";
import { CASES, PROFILE } from "../_data/cases";
import { HomePage } from "../_erp/pages/home";
import { ErpWindow } from "../_erp/shell";
import { THUMBS } from "../_overview/thumbs";

const STATS: Array<[string, string]> = [
    [String(PROFILE.commits), "commits across the web app and the API"],
    ["5", "real pages rebuilt as a mini ERP you can use"],
    ["40+", "pages moved to per-action permissions"],
    ["2", "codebases: Next.js front end, NestJS API"],
];

const FLOW: Array<{ step: string; title: string; body: string }> = [
    { step: "01", title: "Browser", body: "Next.js 16 and React 19. Pages hide what a role cannot do." },
    { step: "02", title: "Middleware", body: "No session cookie, no page. Public routes are listed in one place." },
    { step: "03", title: "Policy guard", body: "@RequireAction checks the tile and the verb on every route." },
    { step: "04", title: "Scope", body: "Campus, segment and class are merged into every query and search." },
    { step: "05", title: "Postgres", body: "Prisma transactions, so a fee save lands whole or not at all." },
];

const SIDE: Array<[string, string]> = [
    ["Audit log", "Field-level before and after, written once a change commits"],
    ["Voucher PDFs", "Generated on the server, with revised and reprint stamps"],
    ["Realtime", "Socket.io for chat and live notifications"],
    ["Schedulers", "Background jobs that can be switched off per environment"],
];

const PRINCIPLES: Array<[string, string]> = [
    ["The server is the boundary", "The UI hides what a role cannot do, but every rule is enforced again in the API: scope, permissions, the order vouchers may be deleted in."],
    ["Money is never rounded twice", "Fee heads keep the template amount, the discounted amount and the scholarship separately, so any voucher can be explained line by line."],
    ["Views are shareable", "Filters are multi-select and live in the URL, so a filtered list can be sent to a colleague and reopened as it was."],
    ["Every change is traceable", "Each piece of work maps to a ticket, and every write the app makes lands in the activity log."],
];

export default function PortfolioOverview() {
    return (
        <>
            {/* Hero */}
            <section className="bg-brand text-white">
                <div className="mx-auto max-w-[1200px] px-4 pb-44 pt-16 md:px-8 md:pt-24">
                    <p className="flex items-center gap-3 text-[13px] font-medium text-on-brand">
                        <span className="h-[3px] w-8 bg-highlight" aria-hidden />
                        {PROFILE.role} · TAFSync
                    </p>
                    <h1 className="mt-6 max-w-[900px] text-[40px] font-semibold leading-[1.04] tracking-[-0.03em] md:text-[64px]">
                        I build the software a school network runs on.
                    </h1>
                    <p className="mt-6 max-w-[620px] text-[18px] leading-8 text-on-brand">
                        TAFSync runs admissions, fees, vouchers, attendance, HR and payroll for students, parents and staff
                        across several campuses. Below is a mini version of it: the real shell and the pages I built, mirrored screen for screen, running in your browser on made-up data with no backend.
                    </p>
                    <div className="mt-9 flex flex-wrap gap-3">
                        <Link href="/portfolio/erp/home" className="inline-flex h-11 items-center gap-2 rounded-md bg-white px-5 text-[14px] font-medium text-brand transition-colors duration-100 hover:bg-brand-tint">
                            Open the mini ERP <ArrowRight className="h-4 w-4" aria-hidden />
                        </Link>
                        <a href="#work" className="inline-flex h-11 items-center rounded-md border border-[#5A80AE] px-5 text-[14px] font-medium text-white transition-colors duration-100 hover:bg-brand-ink-2">
                            See the case studies
                        </a>
                    </div>
                </div>
            </section>

            {/* Live product, overlapping the hero */}
            <div className="mx-auto -mt-28 max-w-[1200px] px-4 md:px-8">
                <ErpWindow path="/home" moduleId="home">
                    <HomePage />
                </ErpWindow>
            </div>

            {/* Stats */}
            <section className="mx-auto max-w-[1200px] px-4 md:px-8">
                <dl className="mt-16 grid grid-cols-2 gap-x-8 gap-y-10 lg:grid-cols-4">
                    {STATS.map(([v, k]) => (
                        <div key={k} className="border-t-2 border-highlight pt-4">
                            <dt className="sr-only">{k}</dt>
                            <dd>
                                <span className="block text-[40px] font-semibold leading-none tracking-tight text-brand-ink tabular-nums">{v}</span>
                                <span className="mt-2 block max-w-[220px] text-[14px] leading-5 text-ink-2">{k}</span>
                            </dd>
                        </div>
                    ))}
                </dl>
            </section>

            {/* Work */}
            <section id="work" className="mx-auto max-w-[1200px] scroll-mt-16 px-4 pt-28 md:px-8">
                <div className="flex flex-wrap items-end justify-between gap-4">
                    <div>
                        <Eyebrow>Selected work</Eyebrow>
                        <h2 className="mt-3 text-[32px] font-semibold leading-10 tracking-tight text-brand-ink">Five pages, each one you can use</h2>
                    </div>
                    <p className="max-w-[420px] text-[15px] leading-6 text-ink-2">
                        Each case study opens with the real page running inside the mini ERP, then explains the problem, how it works and the details that make it hold up.
                    </p>
                </div>
                <div className="mt-10 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
                    {CASES.map((c, i) => {
                        const Thumb = THUMBS[c.slug];
                        return (
                            <Link
                                key={c.slug}
                                href={`/portfolio/${c.slug}`}
                                className="group flex flex-col overflow-hidden rounded-lg border border-line transition-colors duration-100 hover:border-brand"
                            >
                                <div className="flex h-[188px] items-center justify-center border-b border-line bg-brand-tint px-8">
                                    <Thumb />
                                </div>
                                <div className="flex flex-1 flex-col p-5">
                                    <p className="text-[12px] font-medium text-ink-3">
                                        <span className="font-mono text-highlight-ink">{String(i + 1).padStart(2, "0")}</span> · {c.group}
                                    </p>
                                    <p className="mt-1.5 text-[18px] font-semibold text-ink group-hover:text-brand">{c.title}</p>
                                    <p className="mt-1.5 flex-1 text-[14px] leading-6 text-ink-2">{c.summary}</p>
                                    <span className="mt-4 inline-flex items-center gap-1.5 text-[13px] font-medium text-brand">
                                        Open the demo <ArrowRight className="h-3.5 w-3.5 transition-transform duration-100 group-hover:translate-x-0.5" aria-hidden />
                                    </span>
                                </div>
                            </Link>
                        );
                    })}
                </div>
            </section>

            {/* Architecture */}
            <section id="architecture" className="mt-28 scroll-mt-12 bg-brand-ink text-white">
                <div className="mx-auto max-w-[1200px] px-4 py-24 md:px-8">
                    <Eyebrow onDark>Under the hood</Eyebrow>
                    <h2 className="mt-3 max-w-[720px] text-[32px] font-semibold leading-10 tracking-tight">Every request is checked more than once</h2>
                    <p className="mt-4 max-w-[640px] text-[16px] leading-7 text-on-brand">
                        Hiding a button is a courtesy, not security. A request passes the same rules on the way in that the page used to decide what to show.
                    </p>

                    <ol className="mt-12 grid gap-3 lg:grid-cols-5">
                        {FLOW.map((f, i) => (
                            <li key={f.step} className="relative rounded-lg border border-brand-line bg-brand-ink-2 p-5">
                                <span className="font-mono text-[12px] text-highlight">{f.step}</span>
                                <p className="mt-2 text-[15px] font-semibold text-white">{f.title}</p>
                                <p className="mt-1.5 text-[13px] leading-5 text-on-brand">{f.body}</p>
                                {i < FLOW.length - 1 && (
                                    <ArrowRight className="absolute -right-[11px] top-1/2 z-10 hidden h-4 w-4 -translate-y-1/2 text-highlight lg:block" aria-hidden />
                                )}
                            </li>
                        ))}
                    </ol>

                    <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                        {SIDE.map(([t, b]) => (
                            <div key={t} className="rounded-lg border border-dashed border-brand-line p-4">
                                <p className="text-[13px] font-semibold text-white">{t}</p>
                                <p className="mt-1 text-[13px] leading-5 text-on-brand-2">{b}</p>
                            </div>
                        ))}
                    </div>
                </div>
            </section>

            {/* Principles */}
            <section className="mx-auto max-w-[1200px] px-4 py-28 md:px-8">
                <Eyebrow>How I work</Eyebrow>
                <h2 className="mt-3 text-[32px] font-semibold leading-10 tracking-tight text-brand-ink">Four rules I hold the code to</h2>
                <div className="mt-10 grid gap-px overflow-hidden rounded-lg border border-line bg-line md:grid-cols-2">
                    {PRINCIPLES.map(([t, b], i) => (
                        <div key={t} className="bg-canvas p-8">
                            <span className="font-mono text-[13px] font-semibold text-highlight-ink">{String(i + 1).padStart(2, "0")}</span>
                            <p className="mt-3 text-[18px] font-semibold text-ink">{t}</p>
                            <p className="mt-2 text-[15px] leading-6 text-ink-2">{b}</p>
                        </div>
                    ))}
                </div>
            </section>
        </>
    );
}
