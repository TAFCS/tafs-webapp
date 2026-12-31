// Small static previews for the case-study cards. Drawn with the same tokens
// as the demos, so each card shows the real shape of its page.
import { cx } from "../_components/ui";

const Box = ({ className }: { className?: string }) => <span className={cx("block rounded-[2px]", className)} />;

function StudentFees() {
    const tones = ["bg-ok", "bg-ok", "bg-ok", "bg-warn", "bg-brand", "bg-brand", "bg-line-strong", "bg-line-strong", "bg-line-strong", "bg-line-strong", "bg-line-strong", "bg-line-strong"];
    return (
        <div className="w-full rounded-md border border-line bg-canvas p-3">
            <div className="grid grid-cols-4 gap-1.5">
                {["w-10", "w-8", "w-9", "w-7"].map((w, i) => (
                    <span key={i} className="rounded border border-line p-1.5">
                        <Box className={cx("h-1 bg-line", w)} />
                        <Box className="mt-1.5 h-2 w-12 bg-ink-3" />
                    </span>
                ))}
            </div>
            <div className="mt-2.5 grid grid-cols-12 gap-1">
                {tones.map((t, i) => (
                    <span key={i} className={cx("rounded-[2px] border border-line p-0.5", i === 4 && "border-highlight")}>
                        <Box className={cx("h-1", t)} />
                    </span>
                ))}
            </div>
            <div className="mt-2.5 space-y-1">
                {[0, 1, 2, 3].map((i) => (
                    <span key={i} className={cx("flex items-center gap-2 rounded-[2px] px-1 py-1", i === 2 && "bg-brand-tint")}>
                        <Box className="h-1.5 w-6 bg-line-strong" />
                        <Box className="h-1.5 w-14 bg-line" />
                        <Box className="ml-auto h-1.5 w-8 bg-line-strong" />
                        <Box className={cx("h-1.5 w-1.5 rounded-full", ["bg-ok", "bg-warn", "bg-brand", "bg-line-strong"][i])} />
                    </span>
                ))}
            </div>
        </div>
    );
}

function FeeChallan() {
    return (
        <div className="flex w-full gap-3">
            <div className="flex-1 space-y-1.5 rounded-md border border-line bg-canvas p-3">
                <div className="grid grid-cols-4 gap-1">
                    {[0, 1, 2, 3].map((i) => (
                        <Box key={i} className={cx("h-5 border", i === 0 || i === 2 ? "border-brand bg-brand" : i === 1 ? "border-brand-tint bg-brand-tint" : "border-line")} />
                    ))}
                </div>
                <Box className="mt-2 h-1.5 w-full bg-line" />
                <Box className="h-1.5 w-4/5 bg-line" />
                <Box className="h-3 w-full bg-warn-tint" />
                <div className="flex items-center justify-between pt-1">
                    <Box className="h-1.5 w-10 bg-line-strong" />
                    <span className="h-3 w-6 rounded-full bg-brand" />
                </div>
            </div>
            <div className="relative w-[44%] overflow-hidden rounded-md border border-line bg-canvas">
                <Box className="h-5 rounded-none bg-brand" />
                <div className="space-y-1.5 p-2.5">
                    <Box className="h-1.5 w-3/4 bg-line" />
                    <Box className="h-1.5 w-1/2 bg-line" />
                    <Box className="mt-2 h-1.5 w-full bg-line-strong" />
                    <Box className="h-1.5 w-full bg-line-strong" />
                    <Box className="mt-2 h-0.5 w-full bg-ink" />
                    <Box className="ml-auto h-2 w-1/2 bg-ink" />
                </div>
                <span className="absolute right-2 top-[42%] -rotate-[18deg] rounded-[2px] border border-highlight px-1 text-[7px] font-semibold tracking-widest text-highlight">REVISED</span>
            </div>
        </div>
    );
}

function Vouchers() {
    return (
        <div className="w-full rounded-md border border-line bg-canvas p-3">
            <span className="flex items-center justify-between text-[9px] text-ink-3">
                <span className="font-mono line-through">#20399</span>
                <span className="font-mono">42,800</span>
            </span>
            <span className="mt-1 flex h-2.5 overflow-hidden rounded-[2px]">
                <span className="w-1/2 bg-ok" />
                <span className="w-1/2 bg-brand" />
            </span>
            <span className="mx-auto my-1.5 block h-3 w-px bg-line-strong" />
            <div className="grid grid-cols-2 gap-2">
                <span className="rounded-[3px] border border-line border-l-[3px] border-l-ok p-2">
                    <Box className="h-1.5 w-10 bg-line" />
                    <span className="mt-1 block font-mono text-[10px] text-ink">21,400</span>
                </span>
                <span className="rounded-[3px] border border-line border-l-[3px] border-l-brand p-2">
                    <Box className="h-1.5 w-12 bg-line" />
                    <span className="mt-1 block font-mono text-[10px] text-ink">21,400</span>
                </span>
            </div>
        </div>
    );
}


function Permissions() {
    const grid = [
        [1, 1, 0],
        [1, 0, 0],
        [1, 1, 0],
        [1, 0, 0],
        [1, 0, 0],
    ];
    return (
        <div className="w-full overflow-hidden rounded-md border border-line bg-canvas">
            <div className="grid grid-cols-[1fr_repeat(3,40px)] border-b border-line bg-sunken">
                <span className="px-2 py-1.5">
                    <Box className="h-1.5 w-10 bg-line-strong" />
                </span>
                {[0, 1, 2].map((i) => (
                    <span key={i} className={cx("flex items-center justify-center py-1.5", i === 1 && "bg-brand")}>
                        <span className={cx("h-2.5 w-2.5 rounded-full", i === 1 ? "bg-brand-ink" : "bg-brand-tint ring-1 ring-[#c7d6e8]")} />
                    </span>
                ))}
            </div>
            {grid.map((row, r) => (
                <div key={r} className="grid grid-cols-[1fr_repeat(3,40px)] border-b border-line last:border-b-0">
                    <span className="px-2 py-1.5">
                        <Box className="h-1.5 w-14 bg-line" />
                    </span>
                    {[0, 1, 2].map((c) => {
                        const on = c === 0 || row[c - 1] === 1;
                        return (
                            <span key={c} className={cx("flex items-center justify-center", c === 1 && "bg-brand-tint")}>
                                <span className={cx("h-2.5 w-2.5 rounded-[2px] border", on ? "border-brand bg-brand" : "border-line-strong bg-canvas")} />
                            </span>
                        );
                    })}
                </div>
            ))}
        </div>
    );
}

function Directory() {
    return (
        <div className="w-full rounded-md border border-line bg-canvas p-3">
            <div className="flex items-center gap-1.5">
                <span className="h-4 flex-1 rounded-full bg-fill" />
                <span className="h-4 w-9 rounded-full bg-brand-ink" />
                <span className="h-4 w-9 rounded-full bg-fill" />
            </div>
            <div className="mt-2.5 grid grid-cols-2 gap-1.5">
                {["bg-ok", "bg-ok", "bg-warn", "bg-ok"].map((t, i) => (
                    <span key={i} className={cx("flex items-start gap-1.5 rounded border p-1.5", i === 1 ? "border-brand" : "border-line")}>
                        <span className="h-5 w-5 shrink-0 rounded-full bg-brand-tint" />
                        <span className="flex-1">
                            <span className="flex items-center gap-1">
                                <Box className="h-1.5 w-10 bg-ink-3" />
                                <Box className={cx("ml-auto h-1.5 w-1.5 rounded-full", t)} />
                            </span>
                            <Box className="mt-1.5 h-1 w-14 bg-line" />
                            <span className="mt-1.5 flex gap-1">
                                <Box className="h-2 w-5 bg-fill" />
                                <Box className="h-2 w-6 bg-brand-tint" />
                            </span>
                        </span>
                    </span>
                ))}
            </div>
        </div>
    );
}

function Logs() {
    return (
        <div className="w-full rounded-md border border-line bg-canvas p-3">
            {[0, 1].map((i) => (
                <div key={i} className={cx("flex items-start gap-2", i === 1 && "mt-3")}>
                    <span className="h-4 w-4 shrink-0 rounded-full bg-brand-tint ring-1 ring-[#c7d6e8]" />
                    <div className="flex-1">
                        <span className="flex items-center gap-1.5">
                            <Box className="h-1.5 w-10 bg-ink-3" />
                            <Box className="h-1.5 w-16 bg-line-strong" />
                            <Box className="ml-auto h-1.5 w-6 bg-line" />
                        </span>
                        {i === 0 && (
                            <span className="mt-1.5 block overflow-hidden rounded-[3px] border border-line">
                                {[0, 1].map((j) => (
                                    <span key={j} className="grid grid-cols-3 border-b border-line last:border-b-0">
                                        <span className="p-1">
                                            <Box className="h-1 w-6 bg-line-strong" />
                                        </span>
                                        <span className="bg-bad-tint p-1">
                                            <Box className="h-1 w-7 bg-bad" />
                                        </span>
                                        <span className="bg-ok-tint p-1">
                                            <Box className="h-1 w-8 bg-ok" />
                                        </span>
                                    </span>
                                ))}
                            </span>
                        )}
                    </div>
                </div>
            ))}
        </div>
    );
}

export const THUMBS: Record<string, () => React.ReactElement> = {
    "student-fees": StudentFees,
    "fee-challan": FeeChallan,
    vouchers: Vouchers,
    "student-directory": Directory,
    "people-access": Permissions,
    "activity-logs": Logs,
};
