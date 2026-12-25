import assert from "node:assert/strict";
import test from "node:test";
import { changedNotice, fillNotice, noticeProblem } from "./app-notice.ts";

const vars = { student_name: "Ali Khan", from_date: "Monday 21 December" };

test("fills what it knows and leaves the rest visible", () => {
  assert.equal(fillNotice("{student_name}: closed from {from_date} {oops}", vars), "Ali Khan: closed from Monday 21 December {oops}");
});

test("says why a message can't be sent", () => {
  assert.equal(noticeProblem({ title: "Closed", body: "{student_name}" }, vars), null);
  assert.match(noticeProblem({ title: " ", body: "x" }, vars), /title/);
  assert.match(noticeProblem({ title: "x", body: "" }, vars), /message/);
  assert.match(noticeProblem({ title: "x", body: "{amount}" }, vars), /\{amount\}/);
});

test("untouched wording is not sent, so the saved template is used", () => {
  const saved = { title: "Closed", body: "Hello" };
  assert.deepEqual(changedNotice({ ...saved }, saved), {});
  assert.deepEqual(changedNotice({ title: "Closed ", body: "Hi" }, saved), { notice_title: "Closed", notice_body: "Hi" });
});
