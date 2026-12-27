import { test } from "node:test";
import assert from "node:assert/strict";
import { computeRosterCampusOptions, pruneIds } from "./roster-campus-filters.ts";

const scheduleClasses = [
    { id: 10, description: "Grade IX", doc_type: "ADMIT_CARD" },
    { id: 20, description: "O-I", doc_type: "STATEMENT_OF_ENTRY" },
    { id: 30, description: "O-II", doc_type: "STATEMENT_OF_ENTRY" },
];

const allSections = [
    { id: 1, description: "A" },
    { id: 2, description: "B" },
    { id: 3, description: "C" },
    { id: 4, description: "Global-Only" },
];

const campuses = [
    {
        id: 100,
        offered_classes: [
            {
                id: 10,
                is_active: true,
                sections: [
                    { id: 2, description: "B", is_active: true },
                    { id: 1, description: "A", is_active: true },
                    { id: 9, description: "Inactive", is_active: false },
                ],
            },
            {
                id: 20,
                is_active: false,
                sections: [{ id: 3, description: "C", is_active: true }],
            },
        ],
    },
    {
        id: 200,
        offered_classes: [
            {
                id: 20,
                is_active: true,
                sections: [{ id: 3, description: "C", is_active: true }],
            },
            {
                id: 30,
                is_active: true,
                sections: [{ id: 1, description: "A", is_active: true }],
            },
        ],
    },
];

test("narrows Class and Section options to active offerings for the selected campus", () => {
    const out = computeRosterCampusOptions({
        campuses,
        campusIds: [100],
        classIds: [],
        yourCampuses: [100, 200],
        yourClasses: [10, 20, 30],
        scheduleClasses,
        allSections,
    });

    assert.equal(out.hasOfferedMetadata, true);
    assert.deepEqual(out.classes.map((c) => c.id), [10]);
    assert.deepEqual(out.sections, [
        { id: 1, label: "A" },
        { id: 2, label: "B" },
    ]);
});

test("unions Class and Section options across multiple selected campuses", () => {
    const out = computeRosterCampusOptions({
        campuses,
        campusIds: [100, 200],
        classIds: [],
        yourCampuses: [100, 200],
        yourClasses: [10, 20, 30],
        scheduleClasses,
        allSections,
    });

    assert.equal(out.hasOfferedMetadata, true);
    assert.deepEqual(out.classes.map((c) => c.id), [10, 20, 30]);
    assert.deepEqual(out.sections, [
        { id: 1, label: "A" },
        { id: 2, label: "B" },
        { id: 3, label: "C" },
    ]);
});

test("narrows Section options further when a valid class is selected", () => {
    const out = computeRosterCampusOptions({
        campuses,
        campusIds: [200],
        classIds: [20],
        yourCampuses: [100, 200],
        yourClasses: [10, 20, 30],
        scheduleClasses,
        allSections,
    });

    assert.deepEqual(out.sections, [{ id: 3, label: "C" }]);
});

test("keeps valid sections when switching campus leaves a stale class selected", () => {
    const out = computeRosterCampusOptions({
        campuses,
        campusIds: [100],
        classIds: [20], // not active at campus 100
        yourCampuses: [100, 200],
        yourClasses: [10, 20, 30],
        scheduleClasses,
        allSections,
    });

    assert.deepEqual(out.classes.map((c) => c.id), [10]);
    assert.deepEqual(out.sections, [
        { id: 1, label: "A" },
        { id: 2, label: "B" },
    ]);
});

test("respects yourClasses scope even when a campus offers other classes", () => {
    const out = computeRosterCampusOptions({
        campuses,
        campusIds: [200],
        classIds: [],
        yourCampuses: [200],
        yourClasses: [30],
        scheduleClasses,
        allSections,
    });

    assert.deepEqual(out.classes.map((c) => c.id), [30]);
    assert.deepEqual(out.sections, [{ id: 1, label: "A" }]);
});

test("falls back when campuses have not loaded or any active campus lacks offered_classes metadata", () => {
    const unloaded = computeRosterCampusOptions({
        campuses: [],
        campusIds: [100],
        classIds: [],
        yourCampuses: [100, 200],
        yourClasses: [10, 20, 30],
        scheduleClasses,
        allSections,
    });
    assert.equal(unloaded.hasOfferedMetadata, false);
    assert.deepEqual(unloaded.classes.map((c) => c.id), [10, 20, 30]);
    assert.equal(unloaded.sections.length, 4);

    const partial = computeRosterCampusOptions({
        campuses: [campuses[0], { id: 200 }],
        campusIds: [100, 200],
        classIds: [],
        yourCampuses: [100, 200],
        yourClasses: [10, 20, 30],
        scheduleClasses,
        allSections,
    });
    assert.equal(partial.hasOfferedMetadata, false);
    assert.deepEqual(partial.classes.map((c) => c.id), [10, 20, 30]);
    assert.equal(partial.sections.length, 4);
});

test("falls back when a requested campus is missing from the loaded list", () => {
    const missing = computeRosterCampusOptions({
        campuses: [campuses[0]],
        campusIds: [100, 999],
        classIds: [],
        yourCampuses: [100],
        yourClasses: [10, 20, 30],
        scheduleClasses,
        allSections,
    });
    assert.equal(missing.hasOfferedMetadata, false);
    assert.deepEqual(missing.classes.map((c) => c.id), [10, 20, 30]);
});

test("pruneIds drops disallowed ids and preserves array identity when unchanged", () => {
    const prev = [1, 2];
    assert.equal(pruneIds(prev, new Set([1, 2, 3])), prev);
    assert.deepEqual(pruneIds(prev, new Set([2, 3])), [2]);
});

test("deduplicates repeated campus ids and sorts section labels naturally", () => {
    const numericCampuses = [
        {
            id: 100,
            offered_classes: [
                {
                    id: 10,
                    is_active: true,
                    sections: [
                        { id: 10, description: "Section 10", is_active: true },
                        { id: 2, description: "Section 2", is_active: true },
                        { id: 1, description: "Section 1", is_active: true },
                    ],
                },
            ],
        },
    ];
    const out = computeRosterCampusOptions({
        campuses: numericCampuses,
        campusIds: [100, 100],
        classIds: [],
        yourCampuses: [100],
        yourClasses: [10],
        scheduleClasses,
        allSections,
    });
    assert.equal(out.hasOfferedMetadata, true);
    assert.deepEqual(out.sections.map((s) => s.label), ["Section 1", "Section 2", "Section 10"]);
});
