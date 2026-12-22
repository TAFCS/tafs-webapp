"use client";

// TAFSD-689: the EC Fees tile on Finance opens this page, which lists the
// extracurricular pages the user can open, the same way a module page does.

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { useAuthState } from "@/context/AuthContext";
import { EC_FOLDER_GROUP, NAV_FOLDERS, folderItems, visibleModulesForUser } from "@/lib/nav-config";
import { useAccessCatalog } from "@/hooks/use-access-catalog";

const FOLDER = NAV_FOLDERS.find((f) => f.group === EC_FOLDER_GROUP)!;

export default function ExtracurricularFeesPage() {
    const { user, isLoading: authLoading } = useAuthState();
    const { modules, loading: catalogLoading } = useAccessCatalog();
    // TAFSD-698: until the live catalog arrives, `modules` is the checked-in
    // fallback, whose tiles differ from the live ones, so drawing it flashed
    // the wrong tiles on refresh. Wait for both, and show placeholders.
    const ready = !authLoading && !catalogLoading && !!user;
    const visibleModules = visibleModulesForUser(user, modules);
    const parent = modules.find((m) => m.id === FOLDER.module);
    const items = folderItems(FOLDER, visibleModules);
    const tint = parent ? `${parent.bg} ${parent.color}` : "bg-primary/10 text-primary";

    return (
        <div className="space-y-7">
            <div>
                <Link
                    href={`/dashboard?module=${FOLDER.module}`}
                    className="inline-flex items-center gap-1.5 text-[11px] font-bold text-zinc-400 hover:text-primary transition-colors"
                >
                    <ArrowLeft className="h-3.5 w-3.5" /> {parent?.name ?? "Finance"}
                </Link>
                <div className="flex items-center gap-4 mt-3">
                    <div className={`p-3 rounded-2xl shadow-sm ${tint}`}>
                        <FOLDER.icon className="h-6 w-6" />
                    </div>
                    <div>
                        <h1 className="text-xl font-black text-zinc-900 dark:text-zinc-50 tracking-tight font-outfit">{FOLDER.name}</h1>
                        <p className="text-[13px] text-zinc-400 font-medium mt-0.5 leading-snug">{FOLDER.description}</p>
                    </div>
                </div>
            </div>

            {!ready ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3" aria-busy="true" aria-label="Loading">
                    {Array.from({ length: 6 }).map((_, i) => (
                        <div key={i} className="bg-white dark:bg-zinc-950 border border-zinc-100 dark:border-zinc-800/80 rounded-2xl p-5 flex flex-col gap-3 animate-pulse">
                            <div className="w-10 h-10 rounded-xl bg-zinc-100 dark:bg-zinc-800" />
                            <div className="space-y-2">
                                <div className="h-3.5 w-1/3 rounded bg-zinc-100 dark:bg-zinc-800" />
                                <div className="h-3 w-3/4 rounded bg-zinc-100 dark:bg-zinc-800" />
                            </div>
                        </div>
                    ))}
                </div>
            ) : items.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-zinc-200 dark:border-zinc-800 p-10 text-center text-sm text-zinc-500">
                    You don&apos;t have access to any extracurricular fee page. Ask an admin to grant one in People &amp; Access.
                </div>
            ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {items.map((item) => (
                        <Link
                            key={item.href}
                            href={item.href}
                            className="group bg-white dark:bg-zinc-950 border border-zinc-100 dark:border-zinc-800/80 hover:border-indigo-300 dark:hover:border-indigo-700 rounded-2xl p-5 flex flex-col gap-3 transition-all duration-150 hover:shadow-md"
                        >
                            <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${tint} transition-transform duration-150 group-hover:scale-110`}>
                                <item.icon className="h-5 w-5" />
                            </div>
                            <div className="flex-1">
                                <p className="font-black text-zinc-900 dark:text-zinc-50 text-sm tracking-tight">{item.name}</p>
                                <p className="text-[12px] text-zinc-400 font-medium mt-0.5 leading-snug">{item.description}</p>
                            </div>
                        </Link>
                    ))}
                </div>
            )}
        </div>
    );
}
