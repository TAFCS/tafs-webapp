import api from './api';

// TAFSD-809: permanently delete a staff account created by mistake.
// SUPER_ADMIN only on the server; refused when payroll/money history exists,
// except the top admin deleting a super admin, which keeps the history (TAFSD-875).

export type DeletionItem = { label: string; count: number };

export type StaffDeletionCheck = {
  employee: { id: number; full_name: string | null; employee_code: string | null } | null;
  user: { id: string; username: string | null; full_name: string | null; role: string } | null;
  blockers: DeletionItem[];
  removed: DeletionItem[];
  kept: DeletionItem[];
  can_delete: boolean;
  /** Has history, but the viewer may delete the account and keep the history. */
  can_delete_with_history?: boolean;
};

export type StaffAccountRef = { kind: 'employee'; id: number } | { kind: 'user'; id: string };

interface ApiEnvelope<T> {
  data: T;
}

function base(ref: StaffAccountRef) {
  return ref.kind === 'employee' ? `/v1/hr/employees/${ref.id}` : `/v1/users/${ref.id}`;
}

export const staffDeletionService = {
  async check(ref: StaffAccountRef): Promise<StaffDeletionCheck> {
    const { data } = await api.get<ApiEnvelope<StaffDeletionCheck>>(`${base(ref)}/delete-check`);
    return data.data;
  },
  async remove(ref: StaffAccountRef, withHistory = false): Promise<void> {
    await api.delete(base(ref), {
      params: {
        ...(ref.kind === 'employee' ? { purge: 'true' } : {}),
        ...(withHistory ? { with_history: 'true' } : {}),
      },
    });
  },
};
