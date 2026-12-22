// The one layout every case study uses, so all six read the same way:
// tinted hero → live app window → problem → how it works → details → next.
import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowLeft, ArrowRight, type LucideIcon } from "lucide-react";
import { CASES, caseBySlug, erpHref } from "../_data/cases";
import { ErpWindow } from "../_erp/shell";
import { Eyebrow } from "./ui";

export type Detail = { icon: LucideIcon; title: string; body: ReactNode };

export function CasePage({
    slug,
    headline,
    lede,
    meta,
    demo,
    tryIt,
    problemTitle,
    problem,
    steps,
    details,
}: {
    slug: string;
    headline: string;
    lede: string;
    meta: Array<[string, string]>;
    demo: ReactNode;
    tryIt: string;
    problemTitle: string;
    problem: ReactNode;
    steps: Array<[string, string]>;
    details: Detail[];
}) {
    const { c, index, prev, next } = caseBySlug(slug);

    return (
        <>
            {/* Hero band */}
            <section className="border-b border-line bg-brand-tint">
                <div className="mx-auto max-w-[1200px] px-4 pb-36 pt-12 md:px-8 md:pt-16">
                    <Eyebrow>
                        {c.group} · Case {index + 1} of {CASES.length}
                    </Eyebrow>
                    <h1 className="mt-3 max-w-[820px] text-[36px] font-semibold leading-[1.08] tracking-[-0.02em] text-brand-ink md:text-[48px]">
                        {headline}
                    </h1>
                    <p className="mt-4 max-w-[640px] text-[17px] leading-7 text-ink-2">{lede}</p>
                    <dl className="mt-8 flex flex-wrap gap-x-10 gap-y-4">
                        {meta.map(([k, v]) => (
                            <div key={k}>
                                <dt className="text-[12px] text-ink-3">{k}</dt>
                                <dd className="mt-0.5 text-[14px] font-medium text-brand-ink">{v}</dd>
                            </div>
                        ))}
                    </dl>
                </div>
            </section>

            {/* Live demo, overlapping the band */}
            <div className="mx-auto -mt-24 max-w-[1200px] px-4 md:px-8">
                <ErpWindow path={c.route} moduleId={c.module}>
                    {demo}
                </ErpWindow>
                <p className="mt-3 flex items-start gap-2 text-[13px] text-ink-2">
                    <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-highlight" aria-hidden />
                    <span>
                        <span className="font-medium text-ink">Try it.</span> {tryIt}{" "}
                        <Link href={erpHref(c.route)} className="font-medium text-brand hover:underline">
                            Open it full screen in the mini ERP
                        </Link>
                        .
                    </span>
                </p>
            </div>

            <div className="mx-auto max-w-[1200px] px-4 md:px-8">
                {/* Problem */}
                <section className="mt-24 grid gap-6 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] md:gap-16">
                    <div>
                        <Eyebrow>The problem</Eyebrow>
                        <h2 className="mt-3 text-[28px] font-semibold leading-9 tracking-tight text-brand-ink">{problemTitle}</h2>
                    </div>
                    <div className="space-y-4 text-[17px] leading-7 text-ink-2 md:pt-8">{problem}</div>
                </section>

                {/* How it works */}
                <section className="mt-24">
                    <Eyebrow>How it works</Eyebrow>
                    <ol className="mt-6 grid gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-2 lg:grid-cols-4">
                        {steps.map(([head, body], i) => (
                            <li key={head} className="bg-canvas p-6">
                                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-highlight-tint font-mono text-[13px] font-semibold text-highlight-ink">
                                    {i + 1}
                                </span>
                                <p className="mt-4 text-[15px] font-semibold text-ink">{head}</p>
                                <p className="mt-1.5 text-[14px] leading-6 text-ink-2">{body}</p>
                            </li>
                        ))}
                    </ol>
                </section>

                {/* Details */}
                <section className="mt-24">
                    <Eyebrow>Details that matter</Eyebrow>
                    <div className="mt-6 grid gap-4 md:grid-cols-3">
                        {details.map((d) => (
                            <div key={d.title} className="rounded-lg border border-line p-6">
                                <span className="flex h-9 w-9 items-center justify-center rounded-md bg-brand-tint text-brand">
                                    <d.icon className="h-[18px] w-[18px]" aria-hidden />
                                </span>
                                <p className="mt-4 text-[15px] font-semibold text-ink">{d.title}</p>
                                <p className="mt-1.5 text-[14px] leading-6 text-ink-2">{d.body}</p>
                            </div>
                        ))}
                    </div>
                </section>

                {/* Prev / next */}
                <nav aria-label="More case studies" className="mb-24 mt-24 grid gap-4 border-t border-line pt-10 sm:grid-cols-2">
                    {prev ? (
                        <Link href={`/portfolio/${prev.slug}`} className="group rounded-lg border border-line p-5 transition-colors duration-100 hover:border-brand">
                            <span className="flex items-center gap-1.5 text-[12px] text-ink-3">
                                <ArrowLeft className="h-3.5 w-3.5" aria-hidden /> Previous
                            </span>
                            <span className="mt-1 block text-[17px] font-semibold text-ink group-hover:text-brand">{prev.title}</span>
                        </Link>
                    ) : (
                        <Link href="/portfolio" className="group rounded-lg border border-line p-5 transition-colors duration-100 hover:border-brand">
                            <span className="flex items-center gap-1.5 text-[12px] text-ink-3">
                                <ArrowLeft className="h-3.5 w-3.5" aria-hidden /> Back
                            </span>
                            <span className="mt-1 block text-[17px] font-semibold text-ink group-hover:text-brand">Overview</span>
                        </Link>
                    )}
                    {next && (
                        <Link
                            href={`/portfolio/${next.slug}`}
                            className="group rounded-lg border border-line p-5 text-right transition-colors duration-100 hover:border-brand sm:col-start-2"
                        >
                            <span className="flex items-center justify-end gap-1.5 text-[12px] text-ink-3">
                                Next <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                            </span>
                            <span className="mt-1 block text-[17px] font-semibold text-ink group-hover:text-brand">{next.title}</span>
                        </Link>
                    )}
                </nav>
            </div>
        </>
    );
}
