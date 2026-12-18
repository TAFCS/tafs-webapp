"use client";

// Sheets (DESIGN.md §6): a centred modal and a right-hand drawer, both white
// with 14px corners and the one window shadow over a light scrim.
import { useEffect, useId, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X, type LucideIcon } from "lucide-react";

function useEsc(onClose: () => void) {
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
        document.addEventListener("keydown", onKey);
        return () => document.removeEventListener("keydown", onKey);
    }, [onClose]);
}

/** The round grey close control sheets use. */
export function CloseButton({ onClick, label = "Close" }: { onClick: () => void; label?: string }) {
    return (
        <button type="button" onClick={onClick} className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-fill text-ink-2 transition-colors duration-100 hover:bg-fill-2 hover:text-ink" aria-label={label}>
            <X className="h-3.5 w-3.5" strokeWidth={2.5} />
        </button>
    );
}

export function Modal({
    title,
    subtitle,
    icon: Icon,
    onClose,
    children,
    footer,
    width = 520,
    closeOnBackdrop = true,
}: {
    title: string;
    subtitle?: ReactNode;
    icon?: LucideIcon;
    onClose: () => void;
    children: ReactNode;
    /** Buttons, right-aligned on a grey strip. */
    footer?: ReactNode;
    width?: number;
    /** False for a form: a stray click outside must not throw away what was typed. Esc still closes. */
    closeOnBackdrop?: boolean;
}) {
    useEsc(onClose);
    const titleId = useId();
    if (typeof document === "undefined") return null;
    return createPortal(
        <div className="fixed inset-0 z-[100] flex items-start justify-center overflow-y-auto bg-black/25 p-2 pt-4 sm:p-4 sm:pt-[8vh]" onMouseDown={closeOnBackdrop ? onClose : undefined}>
            <div role="dialog" aria-modal aria-labelledby={titleId} style={{ maxWidth: width }} className="w-full overflow-hidden rounded-[14px] bg-canvas shadow-window" onMouseDown={(e) => e.stopPropagation()}>
                <div className="flex items-start justify-between gap-4 px-4 pb-2 pt-5 sm:px-6">
                    <div className="flex min-w-0 items-start gap-3">
                        {Icon && (
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-brand-tint text-brand">
                                <Icon className="h-[18px] w-[18px]" aria-hidden />
                            </span>
                        )}
                        <div className="min-w-0">
                            <h2 id={titleId} className="text-[17px] font-semibold leading-6 tracking-[-0.01em] text-ink">
                                {title}
                            </h2>
                            {subtitle && <p className="mt-0.5 text-[13px] text-ink-2">{subtitle}</p>}
                        </div>
                    </div>
                    <CloseButton onClick={onClose} />
                </div>
                <div className="px-4 py-4 sm:px-6">{children}</div>
                {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-line bg-sunken px-4 py-3.5 sm:px-6">{footer}</div>}
            </div>
        </div>,
        document.body,
    );
}

export function Drawer({
    title,
    subtitle,
    onClose,
    children,
    footer,
    tabs,
    width = 560,
    closeOnBackdrop = true,
}: {
    title: string;
    subtitle?: ReactNode;
    onClose: () => void;
    children: ReactNode;
    footer?: ReactNode;
    tabs?: ReactNode;
    width?: number;
    /** False for a form: a stray click outside must not throw away what was typed. Esc still closes. */
    closeOnBackdrop?: boolean;
}) {
    useEsc(onClose);
    const titleId = useId();
    if (typeof document === "undefined") return null;
    return createPortal(
        <div className="fixed inset-0 z-[100] flex justify-end bg-black/25 p-2" onMouseDown={closeOnBackdrop ? onClose : undefined}>
            <aside role="dialog" aria-modal aria-labelledby={titleId} style={{ maxWidth: width }} className="flex h-full w-full flex-col overflow-hidden rounded-[14px] bg-canvas shadow-window" onMouseDown={(e) => e.stopPropagation()}>
                <div className="flex items-start justify-between gap-4 px-4 pb-4 pt-5 sm:px-6">
                    <div className="min-w-0">
                        <h2 id={titleId} className="truncate text-[20px] font-semibold leading-7 tracking-[-0.015em] text-ink">
                            {title}
                        </h2>
                        {subtitle && <p className="mt-0.5 text-[13px] text-ink-2 sm:truncate">{subtitle}</p>}
                    </div>
                    <CloseButton onClick={onClose} />
                </div>
                {tabs && <div className="px-4 pb-4 sm:px-6">{tabs}</div>}
                <div className="min-h-0 flex-1 overflow-y-auto border-t border-line px-4 py-5 sm:px-6">{children}</div>
                {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-line bg-sunken px-4 py-3.5 sm:px-6">{footer}</div>}
            </aside>
        </div>,
        document.body,
    );
}
