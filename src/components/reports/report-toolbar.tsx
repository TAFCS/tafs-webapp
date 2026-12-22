"use client";

import { Fragment, type ReactNode } from "react";
import {
    AllFiltersButton,
    CheckList,
    FilterChips,
    FilterGroup,
    FilterLayout,
    FilterPill,
    FiltersPanel,
    MultiSelect,
    toggleIn,
    useFiltersPanel,
    type FilterChip,
    type FilterOption,
} from "@/components/ui";

export type ReportFilter = {
    label: string;
    quick?: ReactNode;
    field?: ReactNode;
    chips: FilterChip[];
};

/** One controlled value for the toolbar, panel and removable selections. */
export function choices<T extends string | number>(
    label: string,
    value: T[],
    options: (FilterOption<T> & { sub?: string })[],
    set: (value: T[]) => void,
    placeholder: string,
    loading = false,
): ReportFilter {
    const onToggle = (id: T) => set(toggleIn(value, id));
    const props = {
        label,
        value,
        placeholder,
        loading,
        onToggle,
        onClear: () => set([]),
        options: options.map((o) => (o.sub ? { ...o, label: o.label + " · " + o.sub } : o)),
    };
    return {
        label,
        quick: <FilterPill {...props} />,
        field: (
            <FilterGroup label={label}>
                {options.length > 0 && options.length <= 5 && !loading ? <CheckList {...props} /> : <MultiSelect {...props} />}
            </FilterGroup>
        ),
        chips: value.map((id) => ({
            key: label + "-" + id,
            label: label + ": " + (options.find((o) => o.id === id)?.label ?? id),
            onRemove: () => onToggle(id),
        })),
    };
}

export function fieldFilter(label: string, value: string, clear: () => void, field?: ReactNode): ReportFilter {
    return { label, field, chips: value ? [{ key: label, label: label + ": " + value, onRemove: clear }] : [] };
}

export type ReportToolbarProps = {
    page: string;
    filters: ReportFilter[];
    onClear: () => void;
    period?: ReactNode;
    search?: ReactNode;
    locked?: ReactNode;
    show?: ReactNode;
    exportSlot?: ReactNode;
};

export function ReportToolbar({ page, filters, onClear, period, search, locked, show, exportSlot }: ReportToolbarProps) {
    const [open, setOpen] = useFiltersPanel(page);
    const count = filters.filter((f) => f.chips.length).length;
    const quick = filters.filter((f) => f.quick).slice(0, 3);
    const panelId = page + "-filters";
    const close = () => setOpen(false);
    const exportsGroup = exportSlot && (
        <div role="group" aria-label="Export" className="flex min-w-0 flex-wrap items-end gap-2 empty:hidden sm:ml-auto">
            {exportSlot}
        </div>
    );
    const panel = (
        <FiltersPanel id={panelId} setCount={count} onClear={onClear} onClose={close}>
            {locked}
            {filters.map((f) => (
                <Fragment key={f.label}>{f.field}</Fragment>
            ))}
        </FiltersPanel>
    );
    return (
        <FilterLayout open={open} onClose={close} panel={panel}>
            <section aria-label="Report controls" className="min-w-0 space-y-4 border-y border-line py-4">
                {period && (
                    <div className="flex flex-wrap items-end justify-between gap-3">
                        {period}
                        {exportsGroup}
                    </div>
                )}
                <div className="flex flex-wrap items-center gap-2">
                    {search}
                    {locked}
                    {quick.map((f) => (
                        <Fragment key={f.label}>{f.quick}</Fragment>
                    ))}
                    <AllFiltersButton open={open} count={count} controls={panelId} onClick={() => setOpen(!open)} />
                    {!period && exportsGroup}
                </div>
                <FilterChips chips={filters.flatMap((f) => f.chips)} onClearAll={onClear} />
                {show && <div className="flex min-w-0 flex-wrap items-end gap-3">{show}</div>}
            </section>
        </FilterLayout>
    );
}
