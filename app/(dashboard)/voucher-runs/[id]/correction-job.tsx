"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { Button, Panel, SearchPill, Select, Status, Tag, cx, inputCls, num, rowCls, th, thNum } from "@/components/ui";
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
const amount = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });
const money = (n: number) => "Rs " + amount(n);
const field = cx(inputCls, "mt-1 block min-w-0 font-normal focus:border-highlight-ink! focus:ring-highlight/20!");
const ccNumber = (cc: number) => String(cc).padStart(5, "0");

function CorrectionTable({
  rows, selection, onSelect,
}: {
  rows: Row[];
  selection: number[];
  onSelect: (cc: number, checked: boolean) => void;
}) {
  if (!rows.length) {
    return <p className="py-8 text-center text-sm text-ink-2">No matching students</p>;
  }

  return (
    <Panel className="@container max-h-[min(55vh,34rem)] overflow-auto">
      <table aria-label="Voucher corrections by student" className="w-full table-fixed text-left text-ink-2">
        <thead className="sticky top-0 z-10 @max-3xl:sr-only">
          <tr>
            <th scope="col" className={cx(th, "w-[23%]")}>Student</th>
            <th scope="col" className={cx(th, "w-[22%]")}>Decision</th>
            <th scope="col" className={cx(th, "w-[16%]")}>Previous voucher</th>
            <th scope="col" className={th}>Fee heads (Rs)</th>
            <th scope="col" className={cx(thNum, "w-[14%]")}>Before due</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const checked = selection.includes(r.cc);
            const allNew = r.heads.length > 0 && r.heads.every((h) => h.added);
            return (
              <tr
                key={r.cc}
                className={cx(
                  "border-b border-line last:border-0 @max-3xl:grid @max-3xl:grid-cols-[1fr_auto] @max-3xl:gap-y-2 @max-3xl:py-3",
                  checked ? "bg-highlight-tint" : rowCls,
                )}
              >
                <td className="px-3 text-[13px] @3xl:py-2.5">
                  <label className={cx("flex items-start gap-2.5", r.eligible && "cursor-pointer")}>
                    <input
                      type="checkbox"
                      className="mt-0.5 size-4 shrink-0 cursor-pointer accent-highlight-ink disabled:cursor-not-allowed"
                      aria-label={`Select ${r.name}, C.C. # ${ccNumber(r.cc)}`}
                      disabled={!r.eligible}
                      checked={checked}
                      onChange={(e) => onSelect(r.cc, e.target.checked)}
                    />
                    <span className="min-w-0">
                      <span className="block font-semibold wrap-anywhere">{r.name}</span>
                      <span className="text-xs tabular-nums text-ink-2">
                        C.C. # {ccNumber(r.cc)}{r.section && ` · Sec. ${r.section}`}
                      </span>
                    </span>
                  </label>
                </td>
                <td className="px-3 text-xs @max-3xl:col-span-full @3xl:py-2.5">
                  <Status tone={r.eligible ? "ok" : r.action === "SKIP" ? "muted" : "warn"}>
                    {actions[r.action]}
                  </Status>
                  <p className="mt-0.5 text-ink-2">
                    {r.action === "REISSUE" ? "Reissue outstanding fees" : r.reason}
                  </p>
                  {r.paid_amount > 0 && <p className="mt-1 font-medium">Paid this month {money(r.paid_amount)}</p>}
                  {r.arrears > 0 && <p className="mt-1 font-medium text-warn">Earlier dues {money(r.arrears)}</p>}
                </td>
                <td className="wrap-anywhere px-3 text-xs tabular-nums @max-3xl:col-span-full @3xl:py-2.5">
                  <span className="text-ink-3 @3xl:hidden">Previous voucher </span>
                  {r.previous_id ? (
                    <>
                      <span className="font-medium">#{r.previous_id}</span>{" "}
                      <span className="text-ink-2 @3xl:block">{r.previous_status?.replaceAll("_", " ") ?? "Missing"}</span>
                      {r.previous_amount !== null && <span className="block">{money(r.previous_amount)}</span>}
                    </>
                  ) : "—"}
                </td>
                <td className="px-3 text-xs @max-3xl:col-span-full @3xl:py-2.5">
                  <div className="space-y-0.5">
                    {r.heads.map((h) => (
                      <div key={h.id} className="flex items-baseline justify-between gap-2">
                        <span className="wrap-anywhere">
                          {h.label}{h.added && !allNew && <> <Tag>Unissued</Tag></>}
                        </span>
                        <span className="shrink-0 tabular-nums">{amount(h.amount)}</span>
                      </div>
                    ))}
                    {!r.heads.length && <span className="text-ink-3">No outstanding fees</span>}
                    {allNew && <span className="block text-ink-2">All fees unissued</span>}
                  </div>
                </td>
                <td className={cx(num, "px-3 text-[13px] font-semibold @max-3xl:col-start-2 @max-3xl:row-start-1 @3xl:py-2.5")}>
                  <span className="block text-xs font-normal text-ink-3 @3xl:hidden">Before due</span>
                  {r.amount === null ? "—" : money(r.amount)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Panel>
  );
}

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
  const term = query.trim().toLowerCase();
  const visible = rows.filter(
    (r) =>
      (!filter || filter === r.action) &&
      (!section || section === r.section) &&
      `${ccNumber(r.cc)} ${r.name}`.toLowerCase().includes(term),
  );
  const missing = visible.filter((r) => r.action === "REISSUE" && r.eligible);
  const selected = rows.filter((r) => selection.includes(r.cc));
  const hidden = selected.length - visible.filter((r) => selection.includes(r.cc)).length;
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
    <section className="min-w-0 rounded-xl border border-line bg-canvas p-4 text-sm text-ink-2">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">Correct {month} vouchers</h2>
          <p className="mt-1 text-[13px] text-ink-2">
            Review missing vouchers and new fee heads without reopening the run.
          </p>
        </div>
        <Button variant={options ? "secondary" : "cta"} disabled={busy} onClick={open} aria-expanded={!!options}>
          {options ? "Close correction" : "New correction job"}
        </Button>
      </div>
      {options && (
        <fieldset disabled={busy} className="mt-4 min-w-0 space-y-4 border-t border-line pt-4">
          <div className="grid gap-3 text-[13px] font-medium sm:grid-cols-2 lg:grid-cols-4">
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
              <label className="flex items-center gap-2 self-center">
                <input
                  type="checkbox"
                  className="size-4 accent-highlight-ink"
                  checked={form.is_revised}
                  onChange={(e) => change({ is_revised: e.target.checked })}
                />{" "}
                Print REVISED
              </label>
            )}
          </div>
          <Button
            variant={plan ? "secondary" : "cta"}
            disabled={
              !source || !form.class_id || !options.banks.some((b) => b.id === form.bank_account_id) || busy
            }
            onClick={preview}
          >
            Preview only
          </Button>
          {busy && <span role="status"> Working…</span>}
          {plan && (
            <div className="space-y-3 border-t border-line pt-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-base font-semibold">Review students</h3>
                <span role="status" className="text-[13px] tabular-nums text-ink-2">
                  Showing {visible.length} of {rows.length} students
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <SearchPill label="Find a student" placeholder="Search name or C.C. #" value={query} onChange={search} />
                <Select aria-label="Section" value={section} onChange={setSection}>
                  <option value="">All sections</option>
                  {[...new Set(rows.map((r) => r.section).filter(Boolean))].sort().map((s) => (
                    <option key={s} value={s}>Section {s}</option>
                  ))}
                </Select>
                <Select aria-label="Decision" value={filter} onChange={setFilter}>
                  <option value="">All decisions</option>
                  {Object.entries(actions).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v} ({rows.filter((r) => r.action === k).length})
                    </option>
                  ))}
                </Select>
                <div className="flex flex-wrap gap-1 sm:ml-auto">
                  <Button
                    disabled={!missing.length}
                    title="Replace the selection with only the missing vouchers shown"
                    onClick={() => select(missing.map((r) => r.cc))}
                  >
                    Select missing only ({missing.length})
                  </Button>
                  <Button variant="ghost" size="sm" className="self-center" disabled={!selection.length} onClick={() => select([])}>
                    Clear selection
                  </Button>
                </div>
              </div>
              <CorrectionTable
                rows={visible}
                selection={selection}
                onSelect={(cc, checked) =>
                  select((prev) => checked ? [...prev, cc] : prev.filter((id) => id !== cc))
                }
              />
              <div className="space-y-3 rounded-xl bg-sunken p-4">
                <div className="flex flex-wrap items-center justify-between gap-2" role="status">
                  <div>
                    <p className="font-semibold">{selected.length} selected</p>
                    <p className="mt-0.5 text-xs text-ink-2">
                      {replaces} unpaid replacements · {extra} outside the original run
                    </p>
                  </div>
                  <div className="sm:text-right">
                    <p className="text-xs text-ink-2">Total before due</p>
                    <p className="text-lg font-semibold tabular-nums">{money(total)}</p>
                  </div>
                </div>
                {hidden > 0 && (
                  <p role="alert" className="text-[13px] font-medium text-warn">
                    {hidden} selected outside the current filters and included in this total.
                  </p>
                )}
                <div className="flex flex-wrap items-end gap-3">
                  <label className="min-w-0 grow basis-64 text-[13px] font-medium">
                    Reason for correction
                    <input
                      maxLength={500}
                      className={field}
                      value={reason}
                      placeholder="Explain why these vouchers need correcting"
                      onChange={(e) => setReason(e.target.value)}
                    />
                  </label>
                  <Button
                    variant="cta"
                    onClick={issue}
                    disabled={busy || !selected.length || selected.length > 500 || !reason.trim()}
                  >
                    Review and issue selected
                  </Button>
                </div>
                <p className="text-xs text-ink-2">
                  {plan.settings.bank_name} · {plan.settings.apply_late_fee
                    ? money(plan.settings.late_fee_amount) + " late fee per voucher"
                    : "No late fee"} · {delivery[form.delivery]}
                </p>
              </div>
            </div>
          )}
        </fieldset>
      )}
      {noticeDialog}
    </section>
  );
}
