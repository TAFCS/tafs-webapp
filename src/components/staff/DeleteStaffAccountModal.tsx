"use client";

// TAFSD-809: the confirmation for permanently deleting a staff account made by
// mistake. It says what blocks the delete, or exactly what goes with it,
// before anything is removed. Shown to super admins only.
import { useEffect, useState } from "react";
import { Loader2, Trash2 } from "lucide-react";
import { Banner, Button, Modal } from "@/components/ui";
import { staffDeletionService, type StaffAccountRef, type StaffDeletionCheck } from "@/lib/staff-deletion.service";

function errorText(err: unknown, fallback: string) {
  const msg = (err as { response?: { data?: { message?: unknown } } })?.response?.data?.message;
  return typeof msg === "string" ? msg : Array.isArray(msg) ? msg.join(", ") : fallback;
}

export function DeleteStaffAccountModal({
  account,
  name,
  onClose,
  onDeleted,
}: {
  account: StaffAccountRef;
  name: string;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const [check, setCheck] = useState<StaffDeletionCheck | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let live = true;
    staffDeletionService
      .check(account)
      .then((c) => live && setCheck(c))
      .catch((e) => live && setError(errorText(e, "Could not check this account.")));
    return () => {
      live = false;
    };
  }, [account]);

  const confirm = async () => {
    setDeleting(true);
    setError(null);
    try {
      await staffDeletionService.remove(account);
      onDeleted();
    } catch (e) {
      setError(errorText(e, "The account was not deleted."));
      setDeleting(false);
    }
  };

  const login = check?.user?.username;
  const profile = check?.employee;

  return (
    <Modal
      title={`Delete ${name}?`}
      subtitle="For accounts created by mistake. This cannot be undone."
      icon={Trash2}
      onClose={deleting ? () => {} : onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={deleting}>
            Cancel
          </Button>
          <Button
            variant="danger"
            onClick={confirm}
            disabled={!check?.can_delete || deleting}
            title={!check ? "Checking the account" : !check.can_delete ? "This account has history that must be kept" : undefined}
          >
            {deleting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Delete permanently
          </Button>
        </>
      }
    >
      {!check && !error && (
        <p className="flex items-center gap-2 text-[13px] text-ink-2">
          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Checking what is linked to this account…
        </p>
      )}
      {error && <Banner tone="bad">{error}</Banner>}
      {check && !check.can_delete && (
        <Banner tone="warn" title="This account cannot be deleted">
          It has {check.blockers.map((b) => `${b.count} ${b.label}`).join(", ")}. Mark it Inactive instead, which keeps that history.
        </Banner>
      )}
      {check?.can_delete && (
        <div className="space-y-3 text-[13px] text-ink-2">
          <p>This removes:</p>
          <ul className="list-disc space-y-1 pl-5">
            {profile && (
              <li>
                Employee profile <span className="font-semibold text-ink">{profile.full_name ?? `#${profile.id}`}</span>
                {profile.employee_code ? ` (${profile.employee_code})` : ""}
              </li>
            )}
            {login && (
              <li>
                Login <span className="font-semibold text-ink">{login}</span>
                {check.user?.role === "SUPER_ADMIN" ? " (super admin)" : ""}
              </li>
            )}
            {check.removed.map((r) => (
              <li key={r.label}>
                {r.count} {r.label}
              </li>
            ))}
          </ul>
          {check.kept.map((k) => (
            <p key={k.label} className="text-ink-3">
              {k.count} {k.label}
            </p>
          ))}
        </div>
      )}
    </Modal>
  );
}
