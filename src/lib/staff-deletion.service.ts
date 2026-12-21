import api from './api';

// TAFSD-809: permanently delete a staff account created by mistake.
// SUPER_ADMIN only on the server; refused when payroll/money history exists.

export type DeletionItem = { label: string; count: number };

export type StaffDeletionCheck = {
  employee: { id: number; full_name: string | null; employee_code: string | null } | null;
  user: { id: string; username: string | null; full_name: string | null; role: string } | null;
  blockers: DeletionItem[];
  removed: DeletionItem[];
  kept: DeletionItem[];
  can_delete: boolean;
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
  async remove(ref: StaffAccountRef): Promise<void> {
    if (ref.kind === 'employee') {
      await api.delete(base(ref), { params: { purge: 'true' } });
    } else {
      await api.delete(base(ref));
    }
  },
};
