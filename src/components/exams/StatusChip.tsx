/** TAFSD-762: a run's Draft / Published chip. */
export function StatusChip({ status }: { status: "DRAFT" | "PUBLISHED" }) {
    return status === "PUBLISHED" ? (
        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-bold text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300">Published</span>
    ) : (
        <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-xs font-bold text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">Draft</span>
    );
}
