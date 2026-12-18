"use client";
import { useId, useMemo } from "react";
import { useAppSelector } from "@/store/hooks";
import type { CampusClass } from "@/store/slices/campusesSlice";
import { useUserScope } from "@/hooks/use-tile-access";
import { FieldLabel, Select, cx } from "@/components/ui";
import { Optional, Req } from "./bulk-shared";

/** The shape of a campus row this picker actually reads. */
type CampusOption = {
    id: number;
    campus_name: string;
    offered_classes?: CampusClass[];
};

export interface ScopeValue {
    campusId: string;
    classId: string;
    sectionId: string;
}

interface Props {
    value: ScopeValue;
    onChange: (v: ScopeValue) => void;
    /** When set, only matching classes appear in the class dropdown */
    filterClass?: (cls: CampusClass) => boolean;
    /** Restrict class list to these class IDs (principal band scope) */
    allowedClassIds?: number[];
    /** Lock campus dropdown to this campus ID */
    lockCampusId?: number;
    /** Require class + section selection (no "All" options) */
    requireClassAndSection?: boolean;
    /** Require class only, leaving section optional (implied by requireClassAndSection) */
    requireClass?: boolean;
    /** Hide campus select dropdown */
    hideCampusSelect?: boolean;
}

// The scope of one bulk write: the campus it runs on, and optionally one class
// and section in it. It names what a write touches, so it stays one value each.
export function ScopeBlock({
    value,
    onChange,
    filterClass,
    allowedClassIds,
    lockCampusId,
    requireClassAndSection = false,
    requireClass = false,
    hideCampusSelect = false,
}: Props) {
    const uid = useId();
    const classRequired = requireClassAndSection || requireClass;
    // Offer only what the user's universal scope allows. The API asserts the
    // same thing (ScopeService.assertCampus/Class/Section on every bulk route);
    // this just stops the picker offering a choice that would be refused.
    const { filterOptions } = useUserScope();
    const allCampuses: CampusOption[] = useAppSelector((s: any) => s.campuses.items);
    const campuses = useMemo(() => {
        const inScope = filterOptions("campuses", allCampuses, (c) => c.id);
        if (lockCampusId != null) {
            return inScope.filter((c) => c.id === lockCampusId);
        }
        return inScope;
    }, [allCampuses, lockCampusId, filterOptions]);

    const selectedCampus = campuses.find((c: any) => String(c.id) === value.campusId);
    const availableClasses: CampusClass[] = useMemo(() => {
        const offered = selectedCampus?.offered_classes ?? [];
        let list = offered;
        if (allowedClassIds?.length) {
            const set = new Set(allowedClassIds);
            list = list.filter((c: CampusClass) => set.has(c.id));
        }
        list = filterOptions("classes", list as CampusClass[], (c) => c.id);
        return filterClass ? list.filter(filterClass) : list;
    }, [selectedCampus, filterClass, allowedClassIds, filterOptions]);
    const selectedClass = availableClasses.find((c) => String(c.id) === value.classId);
    const availableSections: CampusClass["sections"] = filterOptions(
        "sections",
        selectedClass?.sections ?? [],
        (sec: { id: number }) => sec.id,
    );

    return (
        <fieldset className="min-w-0">
            <legend className="mb-3 text-[15px] font-semibold text-ink">Scope</legend>
            <div className={cx("grid grid-cols-1 gap-3", hideCampusSelect ? "sm:grid-cols-2" : "sm:grid-cols-3")}>
                {/* Campus */}
                {!hideCampusSelect && (
                    <div className="min-w-0">
                        <FieldLabel htmlFor={`${uid}-campus`}>
                            Campus <Req />
                        </FieldLabel>
                        <Select
                            id={`${uid}-campus`}
                            value={value.campusId}
                            onChange={(v) => onChange({ campusId: v, classId: "", sectionId: "" })}
                            disabled={lockCampusId != null}
                            title={lockCampusId != null ? "Your access is limited to this campus" : undefined}
                        >
                            <option value="">Select campus…</option>
                            {campuses.map((c: { id: number; campus_name: string }) => (
                                <option key={c.id} value={String(c.id)}>{c.campus_name}</option>
                            ))}
                        </Select>
                    </div>
                )}

                {/* Class */}
                <div className="min-w-0">
                    <FieldLabel htmlFor={`${uid}-class`}>
                        Class {classRequired ? <Req /> : <Optional />}
                    </FieldLabel>
                    <Select
                        id={`${uid}-class`}
                        value={value.classId}
                        onChange={(v) => onChange({ ...value, classId: v, sectionId: "" })}
                        disabled={!value.campusId}
                        title={!value.campusId ? "Pick a campus first" : undefined}
                    >
                        <option value="">
                            {classRequired ? "Select class…" : "All classes"}
                        </option>
                        {availableClasses.map((c) => {
                            const code = c.class_code?.trim();
                            const desc = c.description?.trim() || code || `Class ${c.id}`;
                            const label =
                                code && desc.toLowerCase() !== code.toLowerCase() && !desc.includes(code)
                                    ? `${desc} (${code})`
                                    : desc;
                            return (
                                <option key={c.id} value={String(c.id)}>
                                    {label}
                                </option>
                            );
                        })}
                    </Select>
                </div>

                {/* Section */}
                <div className="min-w-0">
                    <FieldLabel htmlFor={`${uid}-section`}>
                        Section {requireClassAndSection ? <Req /> : <Optional />}
                    </FieldLabel>
                    <Select
                        id={`${uid}-section`}
                        value={value.sectionId}
                        onChange={(v) => onChange({ ...value, sectionId: v })}
                        disabled={!value.classId}
                        title={!value.classId ? "Pick a class first" : undefined}
                    >
                        <option value="">
                            {requireClassAndSection ? "Select section…" : "All sections"}
                        </option>
                        {availableSections.map((s) => (
                            <option key={s.id} value={String(s.id)}>{s.description}</option>
                        ))}
                    </Select>
                </div>
            </div>
        </fieldset>
    );
}
