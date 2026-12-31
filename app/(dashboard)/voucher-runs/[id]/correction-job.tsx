"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import api from "@/lib/api";
import { useBulkVoucherAccess } from "@/hooks/use-bulk-voucher-access";
import { runErrMsg } from "@/lib/voucher-runs.service";
import { previewVoucherNotice } from "@/lib/notice-previews";
import { useNoticeCheck } from "@/components/notice-check";

type Options = {
  jobs: {
    id: number;
    campus_ids: number[];
    class_ids: number[];
    bank_account_id: number;
    due_date: string;
    validity_date: string | null;
  }[];
  banks: { id: number; bank_name: string }[];
  placements: {
    campus_id: number;
    class_id: number;
    campuses: { campus_name: string };
    classes: { class_code: string };
  }[];
  today: string;
  stamp: boolean;
};
const delivery = {
  HOLD: "Keep hidden until release",
  RELEASE: "Release without sending a notice",
  NOTIFY: "Release and notify families",
};
const actions = {
  REISSUE: "Missing voucher",
  REVISE: "Replace unpaid",
  SUPPLEMENT: "Outside run",
  HOLD: "Held back",
  REVIEW: "Needs review",
  SKIP: "No action",
};
type Row = {
  cc: number;
  name: string;
  section: string;
  action: keyof typeof actions;
  reason: string;
  eligible: boolean;
  amount: number | null;
  previous_id: number | null;
  previous_status: string | null;
  previous_amount: number | null;
  paid_amount: number;
  arrears: number;
  heads: { id: number; label: string; amount: number; added: boolean }[];
};
type Plan = {
  version: string;
  rows: Row[];
  settings: { fee_date: string; bank_name: string; apply_late_fee: boolean; late_fee_amount: number };
};
const money = (n: number) => "Rs " + n.toLocaleString("en-US", { maximumFractionDigits: 2 });
const field =
  "block w-full mt-1 rounded-lg border border-zinc-300 bg-white p-2 text-sm font-normal dark:border-zinc-700 dark:bg-zinc-900";
const button =
  "rounded-lg border border-zinc-300 px-3 py-2 text-sm font-semibold disabled:opacity-50 dark:border-zinc-600";
const primary =
  "rounded-lg bg-zinc-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900";

export function CorrectionJob({ runId, month }: { runId: number; month: string }) {
  const access = useBulkVoucherAccess();
  const router = useRouter();
  const { checkNotice, noticeDialog } = useNoticeCheck();
  const base = `/v1/voucher-runs/${runId}/corrections`;
  const [options, setOptions] = useState<Options>();
  const [form, setForm] = useState({
    source_job_id: 0,
    campus_id: 0,
    class_id: 0,
    issue_date: "",
    due_date: "",
    validity_date: "",
    bank_account_id: 0,
    delivery: "HOLD" as keyof typeof delivery,
    is_revised: false,
  });
  const [plan, setPlan] = useState<Plan>();
  const [selection, select] = useState<number[]>([]);
  const [reason, setReason] = useState("");
  const [query, search] = useState("");
  const [section, setSection] = useState("");
  const [filter, setFilter] = useState("");
  const [busy, setBusy] = useState(false);
  if (!access.can("start")) return null;

  function reset() {
    setPlan(undefined);
    select([]);
    search("");
    setFilter("");
    setSection("");
    setReason("");
  }
  function change(patch: Partial<typeof form>) {
    reset();
    setForm({ ...form, ...patch });
  }
  async function open() {
    if (options) {
      setOptions(undefined);
      reset();
      return;
    }
    setBusy(true);
    try {
      const data: Options = (await api.get(base + "/options")).data.data;
      setOptions(data);
      setForm({
        ...form,
        source_job_id: 0,
        campus_id: 0,
        class_id: 0,
        issue_date: data.today,
        bank_account_id: 0,
        due_date: "",
        validity_date: "",
        delivery: "HOLD",
        is_revised: false,
      });
    } catch (e) {
      toast.error(runErrMsg(e, "Could not load correction options"));
    } finally {
      setBusy(false);
    }
  }
  async function preview() {
    setBusy(true);
    reset();
    try {
      setPlan((await api.post(base + "/preview", form)).data.data);
    } catch (e) {
      toast.error(runErrMsg(e, "Could not preview this correction"));
    } finally {
      setBusy(false);
    }
  }
  const source = options?.jobs.find((j) => j.id === form.source_job_id);
  const rows = plan?.rows ?? [];
  const visible = rows.filter(
    (r) =>
      (!filter || filter === r.action) &&
      (!section || section === r.section) &&
      `${r.cc} ${r.name}`.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const missing = visible.filter((r) => r.action === "REISSUE" && r.eligible);
  const selected = rows.filter((r) => selection.includes(r.cc));
  const total = selected.reduce((sum, r) => sum + Math.round((r.amount ?? 0) * 100), 0) / 100;
  const replaces = selected.filter((r) => r.action === "REVISE").length;
  const extra = selected.filter((r) => r.action === "SUPPLEMENT").length;
  const summary = `${selected.length} selected · ${money(total)} before due · ${replaces} unpaid replacements · ${extra} outside run`;
  async function issue() {
    if (!plan || !selected.length || !reason.trim() || busy) return;
    if (
      !window.confirm(
        `Issue ${month} corrections?\n${summary}\n${plan.settings.bank_name} · Due ${form.due_date}\n${delivery[form.delivery]}\n\n${selected.map((r) => "C.C. # " + r.cc).join(", ")}`,
      )
    )
      return;
    setBusy(true);
    try {
      const notice =
        form.delivery === "NOTIFY"
          ? await checkNotice({
              total: selected.length,
              subtitle: "Check the message that families will receive for the corrected vouchers.",
              confirmLabel: "Issue and notify",
              load: (i) =>
                previewVoucherNotice({
                  student_id: selected[i].cc,
                  student_fee_ids: selected[i].heads.map((h) => h.id),
                  fee_date_from: plan.settings.fee_date,
                  fee_date_to: plan.settings.fee_date,
                  issue_date: form.issue_date,
                  due_date: form.due_date,
                  hold_back_arrears: true,
                }),
            })
          : {};
      if (!notice) return;
      const res = await api.post(base, {
        ...form,
        ...notice,
        version: plan.version,
        student_ccs: selection,
        reason: reason.trim(),
        confirmation: "ISSUE_SELECTED",
      });
      reset();
      setOptions(undefined);
      toast.success("Correction job started");
      router.push("/bulk-voucher?job=" + res.data.data.job_id);
    } catch (e) {
      reset();
      toast.error(runErrMsg(e, "Check the Run jobs and preview again before retrying."));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="rounded-2xl border border-zinc-200 bg-white p-4 text-sm text-zinc-900 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-bold">Correct {month} vouchers</h2>
          <p className="mt-1 text-zinc-500">
            Review missing vouchers and new fee heads while this Run stays closed.
          </p>
        </div>
        <button className={button} disabled={busy} onClick={open}>
          {options ? "Close correction" : "New correction job"}
        </button>
      </div>
      {options && (
        <fieldset disabled={busy} className="mt-4 min-w-0 space-y-4 border-t pt-4">
          <div className="grid gap-3 font-medium sm:grid-cols-2 lg:grid-cols-4">
            <label>
              Original job
              <select
                className={field}
                value={form.source_job_id}
                onChange={(e) => {
                  const j = options.jobs.find((v) => v.id === Number(e.target.value));
                  change({
                    source_job_id: j?.id ?? 0,
                    bank_account_id: j?.bank_account_id ?? 0,
                    campus_id: 0,
                    class_id: 0,
                    due_date: j?.due_date.slice(0, 10) ?? "",
                    validity_date: (j?.validity_date ?? j?.due_date)?.slice(0, 10) ?? "",
                  });
                }}
              >
                <option value={0}>{options.jobs.length ? "Choose job" : "No completed jobs"}</option>
                {options.jobs.map((j) => (
                  <option key={j.id} value={j.id}>
                    #{j.id} · Due {j.due_date.slice(0, 10)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Campus and class
              <select
                className={field}
                disabled={!source}
                value={[form.campus_id, form.class_id].join("/")}
                onChange={(e) => {
                  const [campus_id, class_id] = e.target.value.split("/").map(Number);
                  change({ campus_id, class_id });
                }}
              >
                <option value="0/0">Choose campus and class</option>
                {source &&
                  options.placements
                    .filter(
                      (p) =>
                        (!source.campus_ids.length || source.campus_ids.includes(p.campus_id)) &&
                        (!source.class_ids.length || source.class_ids.includes(p.class_id)),
                    )
                    .map((p) => (
                      <option key={p.campus_id + "/" + p.class_id} value={p.campus_id + "/" + p.class_id}>
                        {p.campuses.campus_name} · {p.classes.class_code}
                      </option>
                    ))}
              </select>
            </label>
            <label>
              Bank
              <select
                className={field}
                value={form.bank_account_id}
                onChange={(e) => change({ bank_account_id: Number(e.target.value) })}
              >
                <option value={0}>Choose active bank</option>
                {options.banks.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.bank_name} · #{b.id}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Parent access
              <select
                className={field}
                value={form.delivery}
                onChange={(e) => change({ delivery: e.target.value as keyof typeof delivery })}
              >
                {Object.entries(delivery).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            {(["issue_date", "due_date", "validity_date"] as const).map((k, i) => (
              <label key={k}>
                {["Issue date", "Due date", "Valid through"][i]}
                <input
                  type="date"
                  className={field}
                  value={form[k]}
                  onChange={(e) => change({ [k]: e.target.value })}
                />
              </label>
            ))}
            {options.stamp && (
              <label className="self-center">
                <input
                  type="checkbox"
                  checked={form.is_revised}
                  onChange={(e) => change({ is_revised: e.target.checked })}
                />{" "}
                Print REVISED
              </label>
            )}
          </div>
          <button
            className={primary}
            disabled={
              !source || !form.class_id || !options.banks.some((b) => b.id === form.bank_account_id) || busy
            }
            onClick={preview}
          >
            Preview only
          </button>
          {busy && <span role="status"> Working…</span>}
          {plan && (
            <>
              <p role="status">
                {rows.length} students · {plan.settings.bank_name} ·{" "}
                {plan.settings.apply_late_fee
                  ? money(plan.settings.late_fee_amount) + " late fee per voucher"
                  : "No late fee"}{" "}
                · {delivery[form.delivery]}
              </p>
              <div className="flex flex-wrap items-end gap-2">
                <label>
                  Student
                  <input
                    className={field}
                    placeholder="C.C. # or name"
                    value={query}
                    onChange={(e) => search(e.target.value)}
                  />
                </label>
                <label>
                  Section
                  <select className={field} value={section} onChange={(e) => setSection(e.target.value)}>
                    <option value="">All sections</option>
                    {[...new Set(rows.map((r) => r.section).filter(Boolean))].map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Decision
                  <select className={field} value={filter} onChange={(e) => setFilter(e.target.value)}>
                    <option value="">All decisions</option>
                    {Object.entries(actions).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v} ({rows.filter((r) => r.action === k).length})
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  className={button}
                  disabled={!missing.length}
                  onClick={() => select(missing.map((r) => r.cc))}
                >
                  Select only visible missing vouchers ({missing.length})
                </button>
                <button className={button} onClick={() => select([])}>
                  Clear selection
                </button>
              </div>
              <div className="max-h-96 overflow-auto rounded-lg border">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-zinc-100 dark:bg-zinc-800">
                    <tr>
                      {["Student", "Decision", "Previous voucher", "Fee heads", "Before due"].map((s) => (
                        <th key={s} className="p-3">
                          {s}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((r) => (
                      <tr key={r.cc} className="border-t align-top">
                        <td className="p-3">
                          <label>
                            <input
                              type="checkbox"
                              disabled={!r.eligible}
                              checked={selection.includes(r.cc)}
                              onChange={(e) =>
                                select(
                                  e.target.checked
                                    ? [...selection, r.cc]
                                    : selection.filter((cc) => cc !== r.cc),
                                )
                              }
                            />{" "}
                            <strong>{r.name}</strong>
                            <br />
                            C.C. # {r.cc} · {r.section}
                          </label>
                        </td>
                        <td className="max-w-64 p-3">
                          <strong>{actions[r.action]}</strong>
                          <br />
                          {r.reason}
                          {r.paid_amount > 0 && <p>Paid this month {money(r.paid_amount)}</p>}
                          {r.arrears > 0 && <p>Earlier dues {money(r.arrears)}</p>}
                        </td>
                        <td className="p-3">
                          {r.previous_id ? `#${r.previous_id} · ${r.previous_status ?? "Missing"}` : "—"}
                          {r.previous_amount !== null && <p>{money(r.previous_amount)}</p>}
                        </td>
                        <td className="p-3">
                          {r.heads.map((h) => (
                            <p key={h.id}>
                              {h.label} · {money(h.amount)}
                              {h.added ? " · Unissued" : ""}
                            </p>
                          ))}
                        </td>
                        <td className="whitespace-nowrap p-3 font-bold">
                          {r.amount === null ? "—" : money(r.amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!visible.length && <p className="p-3">No matching students</p>}
              </div>
              <p className="font-semibold">{summary}</p>
              {selected.some((r) => !visible.includes(r)) && (
                <p>Some selected students are outside the current filters.</p>
              )}
              <label className="block">
                Reason for correction
                <input
                  maxLength={500}
                  className={field}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </label>
              <button
                className={primary}
                onClick={issue}
                disabled={busy || !selected.length || selected.length > 500 || !reason.trim()}
              >
                Review and issue selected
              </button>
            </>
          )}
        </fieldset>
      )}
      {noticeDialog}
    </section>
  );
}
