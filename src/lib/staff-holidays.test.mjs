import test from "node:test";
import assert from "node:assert/strict";
import { matchingStaff, staffSelection } from "./staff-holidays.ts";

const roster = [
  { id: 1, campus_id: 1, department_id: 10, staff_category_id: 20, segment_id: 30, job_title: "Teacher" },
  { id: 2, campus_id: 1, department_id: 10, staff_category_id: 21, segment_id: 31, job_title: "Coach" },
  { id: 3, campus_id: 2, department_id: 11, staff_category_id: 22, segment_id: 31, job_title: "Clerk" },
  { id: 4, campus_id: 3, department_id: 10, staff_category_id: 20, segment_id: 30, job_title: "Teacher" },
];

test("whole campus and department entries use one target per matching group", () => {
  const all = staffSelection(roster, [1, 2], {}, false);
  assert.equal(all.targets, 2);
  assert.equal(all.payload.individual, false);
  assert.deepEqual(all.payload.employee_ids, [1, 2, 3]);
  const dept = staffSelection(roster, [1, 2], { department_id: ["10"] }, false);
  assert.equal(dept.targets, 1);
  assert.deepEqual(dept.payload.department_ids, [10]);
  assert.deepEqual(dept.payload.employee_ids, [1, 2]);
});

test("OR within each dimension, AND between dimensions, including category and segment", () => {
  const filters = { department_id: ["10", "11"], staff_category_id: ["20", "22"], segment_id: ["31"] };
  const selected = staffSelection(roster, [1, 2], filters, false);
  assert.equal(selected.payload.individual, true);
  assert.deepEqual(selected.payload.employee_ids, [3]);
  assert.deepEqual(matchingStaff(roster, [1, 2], filters, "segment_id").map(e => e.id), [1, 3]);
});

test("employee, restricted and job filters never widen to a campus", () => {
  assert.equal(staffSelection(roster, [1], {}, true).targets, 2);
  assert.equal(staffSelection(roster, [1], { job_title: ["Teacher"] }, false).payload.individual, true);
  assert.deepEqual(staffSelection(roster, [1], { id: ["3"] }, false).payload.employee_ids, []);
  assert.equal(staffSelection(roster, [], {}, false).targets, 0);
});
