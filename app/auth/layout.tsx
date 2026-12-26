import Image from "next/image";
import { ArrowUpRight } from "lucide-react";
import LogoImage from "@/public/logo.png";
import { TAFSYNC_MODULES } from "./_components/modules";

function CloudLink() {
    return (
        <a
            href="https://tafs.cloud"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded text-[13px] text-ink-2 hover:text-brand hover:underline focus-visible:outline-2 focus-visible:outline-brand"
        >
            tafs.cloud
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
        </a>
    );
}

export default function AuthLayout({ children }: { children: React.ReactNode }) {
    return (
        <div className="flex min-h-dvh flex-col justify-center bg-frame px-3 py-5 font-apple text-ink sm:px-8 sm:py-10">
            <div className="mx-auto w-full max-w-[460px] lg:max-w-[960px]">
                <div className="grid items-center gap-5 lg:grid-cols-[1fr_460px] lg:gap-16">
                    <div className="px-2 lg:px-0">
                        <div className="flex items-center gap-3">
                            <Image src={LogoImage} alt="" className="h-10 w-10 shrink-0 object-contain" priority unoptimized />
                            <div className="leading-none">
                                <p className="text-[17px] font-bold tracking-[-0.01em]">TAFSync</p>
                                <p className="mt-1.5 text-[12px] text-ink-2">The American Foundation School</p>
                            </div>
                        </div>

                        <div className="mt-10 hidden lg:block">
                            <p className="text-[26px] font-bold leading-8 tracking-[-0.025em]">
                                Every campus. Every family.<br />
                                All in sync.
                            </p>
                            <p className="mt-2 text-[14px] leading-5 text-ink-2">
                                Students, fees, attendance, staff and parents in one system.
                            </p>
                            <ul className="mt-7 grid grid-cols-2 gap-x-4 gap-y-5 border-t border-line-strong pt-6">
                                {TAFSYNC_MODULES.map(({ icon: Icon, name, detail }) => (
                                    <li key={name} title={detail} className="flex items-center gap-3 text-[14px] font-medium text-ink-2">
                                        <Icon className="h-[18px] w-[18px] text-brand" aria-hidden />
                                        {name}
                                    </li>
                                ))}
                            </ul>
                        </div>
                    </div>

                    {/* The public header has no dashboard Back button to reserve space for. */}
                    <main className="[&_h1]:max-w-full min-w-0 rounded-2xl border border-line bg-canvas px-5 py-7 sm:p-10">
                        {children}
                    </main>
                </div>

                <footer className="mt-6 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-2 text-[12px] text-ink-2 lg:mt-10 lg:px-0">
                    <span>© {new Date().getFullYear()} The American Foundation School</span>
                    <CloudLink />
                </footer>
            </div>
        </div>
    );
}
