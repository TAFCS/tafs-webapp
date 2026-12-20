"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Landmark, Loader2, Pencil, Plus, ShieldAlert, Trash2 } from "lucide-react";
import toast from "react-hot-toast";
import { useAuthState } from "@/context/AuthContext";
import {
    appBankDetailsService,
    bankDetailsErrMsg,
    newIbftAccountId,
    type IbftAccount,
} from "@/lib/app-bank-details.service";
import {
    Button,
    EmptyState,
    Field,
    IconButton,
    Modal,
    PageHeader,
    Panel,
    SettingRow,
    Status,
    StatusPill,
    Switch,
    cx,
    inputCls,
    rowCls,
    td,
    th,
} from "@/components/ui";

/**
 * TAFSD-774: School Setup → App Bank Details. The accounts the parent app
 * lists under "IBFT / Online Transfer Details" on a challan, top first.
 * Hidden accounts stay here but the app leaves them out.
 *
 * Super admins only: the API refuses everyone else by role, reading included,
 * and the tile is superAdminOnly, so it can't be granted away.
 */
export default function AppBankDetailsPage() {
    const { user } = useAuthState();
    const isSuperAdmin = user?.role === "SUPER_ADMIN";

    const [saved, setSaved] = useState<IbftAccount[] | null>(null);
    const [draft, setDraft] = useState<IbftAccount[]>([]);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);
    const [editing, setEditing] = useState<{ index: number | null; account: IbftAccount } | null>(null);

    const load = useCallback(async () => {
        setLoadError(null);
        try {
            const list = await appBankDetailsService.list();
            setSaved(list);
            setDraft(list);
        } catch (err) {
            setLoadError(bankDetailsErrMsg(err, "Couldn't load the app bank details."));
        }
    }, []);

    useEffect(() => {
        if (isSuperAdmin) void load();
    }, [isSuperAdmin, load]);

    const changed = useMemo(() => !!saved && JSON.stringify(saved) !== JSON.stringify(draft), [saved, draft]);
    const shownCount = draft.filter((a) => a.is_active).length;

    const move = (from: number, to: number) => {
        if (to < 0 || to >= draft.length) return;
        setDraft((prev) => {
            const next = [...prev];
            const [row] = next.splice(from, 1);
            next.splice(to, 0, row);
            return next;
        });
    };

    const save = async () => {
        setSaving(true);
        try {
            const list = await appBankDetailsService.save(draft);
            setSaved(list);
            setDraft(list);
            toast.success("Saved. Parents see these accounts the next time they open a challan.");
        } catch (err) {
            toast.error(bankDetailsErrMsg(err, "Couldn't save the app bank details."));
        } finally {
            setSaving(false);
        }
    };

    if (!isSuperAdmin) {
        return (
            <div className="space-y-6 pb-12">
                <PageHeader title="App bank details" subtitle="The IBFT / online transfer accounts parents see on a challan in the app." />
                <Panel>
                    <EmptyState icon={ShieldAlert} title="Only a super admin can view or change these details." />
                </Panel>
            </div>
        );
    }

    return (
        <div className="space-y-6 pb-12">
            <PageHeader
                title="App bank details"
                subtitle="The IBFT / online transfer accounts parents see on a challan in the app, top first."
                actions={
                    saved ? (
                        <>
                            <Button onClick={() => setEditing({ index: null, account: blankAccount() })} disabled={saving}>
                                <Plus className="h-4 w-4" aria-hidden /> Add account
                            </Button>
                            <Button
                                variant="cta"
                                onClick={save}
                                disabled={!changed || saving}
                                title={!changed ? "No changes to save" : undefined}
                            >
                                {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Save changes
                            </Button>
                        </>
                    ) : null
                }
            />

            {saved && (
                <div className="flex flex-wrap items-center gap-2">
                    <StatusPill tone="neutral">
                        {shownCount === 0
                            ? "No account is shown in the app"
                            : `${shownCount} of ${draft.length} shown in the app`}
                    </StatusPill>
                    {changed && (
                        <StatusPill tone="highlight" onClose={() => setDraft(saved)} title="Discard changes">
                            Unsaved changes
                        </StatusPill>
                    )}
                </div>
            )}

            <Panel className="overflow-hidden">
                {loadError ? (
                    <EmptyState
                        icon={Landmark}
                        title={loadError}
                        action={<Button onClick={() => void load()}>Try again</Button>}
                    />
                ) : !saved ? (
                    <div aria-busy className="divide-y divide-line">
                        {[0, 1].map((i) => (
                            <div key={i} className="flex h-12 items-center gap-4 px-3">
                                <div className="h-3 w-6 rounded bg-fill" />
                                <div className="h-3 w-40 rounded bg-fill" />
                                <div className="h-3 w-56 rounded bg-fill" />
                            </div>
                        ))}
                    </div>
                ) : draft.length === 0 ? (
                    <EmptyState
                        icon={Landmark}
                        title="No accounts yet"
                        action={
                            <Button variant="primary" onClick={() => setEditing({ index: null, account: blankAccount() })}>
                                <Plus className="h-4 w-4" aria-hidden /> Add account
                            </Button>
                        }
                    >
                        Until one is added and saved, the app shows no IBFT details on a challan.
                    </EmptyState>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full min-w-[880px]">
                            <thead>
                                <tr>
                                    <th className={cx(th, "w-12")}>#</th>
                                    <th className={th}>Bank</th>
                                    <th className={th}>Account</th>
                                    <th className={th}>IBAN</th>
                                    <th className={th}>Branch</th>
                                    <th className={th}>In the app</th>
                                    <th className={cx(th, "text-right")}>Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {draft.map((a, i) => (
                                    <tr key={a.id} className={rowCls}>
                                        <td className={cx(td, "tabular-nums text-ink-3")}>{i + 1}</td>
                                        <td className={td}>
                                            <div className="whitespace-nowrap font-semibold">{a.bank_name}</div>
                                        </td>
                                        <td className={td}>
                                            <div>{a.account_title}</div>
                                            <div className="text-[12px] tabular-nums text-ink-3">{a.account_number}</div>
                                        </td>
                                        <td className={cx(td, "whitespace-nowrap tabular-nums")}>{a.iban ?? <span className="text-ink-3">None</span>}</td>
                                        <td className={cx(td, "max-w-[260px]")}>
                                            {a.branch || a.branch_code ? (
                                                <>
                                                    {a.branch_code && <div className="tabular-nums">Code {a.branch_code}</div>}
                                                    {a.branch && <div className="truncate text-[12px] text-ink-3" title={a.branch}>{a.branch}</div>}
                                                </>
                                            ) : (
                                                <span className="text-ink-3">None</span>
                                            )}
                                        </td>
                                        <td className={td}>
                                            <Status tone={a.is_active ? "ok" : "muted"}>{a.is_active ? "Shown" : "Hidden"}</Status>
                                        </td>
                                        <td className={td}>
                                            <div className="flex justify-end gap-0.5">
                                                <IconButton icon={ArrowUp} label={`Move ${a.bank_name} up`} onClick={() => move(i, i - 1)} disabled={i === 0 || saving} />
                                                <IconButton icon={ArrowDown} label={`Move ${a.bank_name} down`} onClick={() => move(i, i + 1)} disabled={i === draft.length - 1 || saving} />
                                                <IconButton icon={Pencil} label={`Edit ${a.bank_name}`} onClick={() => setEditing({ index: i, account: a })} disabled={saving} />
                                                <IconButton
                                                    icon={Trash2}
                                                    label={`Remove ${a.bank_name}`}
                                                    onClick={() => setDraft((prev) => prev.filter((_, j) => j !== i))}
                                                    disabled={saving}
                                                />
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </Panel>

            {editing && (
                <AccountForm
                    initial={editing.account}
                    isNew={editing.index === null}
                    otherNumbers={draft.filter((_, j) => j !== editing.index).map((a) => a.account_number)}
                    onClose={() => setEditing(null)}
                    onDone={(account) => {
                        setDraft((prev) =>
                            editing.index === null ? [...prev, account] : prev.map((a, j) => (j === editing.index ? account : a)),
                        );
                        setEditing(null);
                    }}
                />
            )}
        </div>
    );
}

function blankAccount(): IbftAccount {
    return {
        id: newIbftAccountId(),
        bank_name: "",
        account_title: "",
        account_number: "",
        iban: null,
        branch_code: null,
        branch: null,
        is_active: true,
    };
}

const IBAN = /^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/;

/** Add or edit one account. Changes go into the draft; "Save changes" on the page sends them. */
function AccountForm({
    initial,
    isNew,
    otherNumbers,
    onClose,
    onDone,
}: {
    initial: IbftAccount;
    isNew: boolean;
    otherNumbers: string[];
    onClose: () => void;
    onDone: (a: IbftAccount) => void;
}) {
    const [form, setForm] = useState({
        bank_name: initial.bank_name,
        account_title: initial.account_title,
        account_number: initial.account_number,
        iban: initial.iban ?? "",
        branch_code: initial.branch_code ?? "",
        branch: initial.branch ?? "",
        is_active: initial.is_active,
    });
    const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

    const accountNumber = form.account_number.replace(/[\s-]/g, "");
    const iban = form.iban.replace(/\s/g, "").toUpperCase();
    const problem =
        !form.bank_name.trim() ? "Enter the bank."
        : !form.account_title.trim() ? "Enter the account title."
        : !accountNumber ? "Enter the account number."
        : !/^\d+$/.test(accountNumber) ? "The account number takes digits only."
        : otherNumbers.includes(accountNumber) ? "This account number is already listed."
        : iban && !IBAN.test(iban) ? "The IBAN doesn't look right (e.g. PK98MEZN0010280107453476)."
        : form.branch_code.trim() && !/^\d+$/.test(form.branch_code.trim()) ? "The branch code takes digits only."
        : null;

    const done = () => {
        if (problem) return;
        onDone({
            id: initial.id,
            bank_name: form.bank_name.trim().replace(/\s+/g, " ").toUpperCase(),
            account_title: form.account_title.trim().replace(/\s+/g, " "),
            account_number: accountNumber,
            iban: iban || null,
            branch_code: form.branch_code.trim() || null,
            branch: form.branch.trim().replace(/\s+/g, " ") || null,
            is_active: form.is_active,
        });
    };

    return (
        <Modal
            title={isNew ? "Add account" : "Edit account"}
            subtitle="Goes live once you save changes on the page."
            icon={Landmark}
            onClose={onClose}
            closeOnBackdrop={false}
            footer={
                <>
                    <Button onClick={onClose}>Cancel</Button>
                    <Button variant="primary" onClick={done} disabled={!!problem} title={problem ?? undefined}>
                        {isNew ? "Add to list" : "Update list"}
                    </Button>
                </>
            }
        >
            <form
                className="grid grid-cols-1 gap-4 sm:grid-cols-2"
                onSubmit={(e) => {
                    e.preventDefault();
                    done();
                }}
            >
                <Field label="Bank" htmlFor="ibft-bank">
                    <input id="ibft-bank" className={inputCls} value={form.bank_name} onChange={set("bank_name")} placeholder="MEEZAN BANK" maxLength={100} autoFocus />
                </Field>
                <Field label="Account title" htmlFor="ibft-title">
                    <input id="ibft-title" className={inputCls} value={form.account_title} onChange={set("account_title")} maxLength={100} />
                </Field>
                <Field label="Account number" htmlFor="ibft-number" hint="Digits only">
                    <input id="ibft-number" className={cx(inputCls, "tabular-nums")} value={form.account_number} onChange={set("account_number")} inputMode="numeric" maxLength={50} />
                </Field>
                <Field label="IBAN" htmlFor="ibft-iban" hint="Optional">
                    <input id="ibft-iban" className={cx(inputCls, "tabular-nums")} value={form.iban} onChange={set("iban")} placeholder="PK00XXXX0000000000000000" maxLength={50} />
                </Field>
                <Field label="Branch code" htmlFor="ibft-code" hint="Optional, digits only">
                    <input id="ibft-code" className={cx(inputCls, "tabular-nums")} value={form.branch_code} onChange={set("branch_code")} inputMode="numeric" maxLength={20} />
                </Field>
                <Field label="Branch" htmlFor="ibft-branch" hint="Optional, address as parents should see it">
                    <input id="ibft-branch" className={inputCls} value={form.branch} onChange={set("branch")} maxLength={255} />
                </Field>
                <div className="sm:col-span-2">
                    <SettingRow title="Show in the app" hint="A hidden account stays on this list, but parents don't see it.">
                        <Switch checked={form.is_active} onChange={(v) => setForm((f) => ({ ...f, is_active: v }))} label="Show in the app" />
                    </SettingRow>
                </div>
                {problem && <p className="text-[12px] text-ink-3 sm:col-span-2">{problem}</p>}
                <button type="submit" hidden aria-hidden />
            </form>
        </Modal>
    );
}
