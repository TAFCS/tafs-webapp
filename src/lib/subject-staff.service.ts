import api from "./api";
import type { Catalog, RunChoice, Outcome, StaffRole, Target } from "./subject-staff";

const path = "/v1/exam-subject-staff/";
type Batch = { role: StaffRole; userIds: string[]; targets: Target[]; confirmGrants?: boolean };
export const subjectStaff = {
    runs: async () => (await api.get<{ data: RunChoice[] }>(path + "runs")).data.data,
    catalog: async (runIds: number[]) => (await api.post<{ data: Catalog }>(path + "catalog", { runIds })).data.data,
    preview: async (batch: Batch) => (await api.post<{ data: Outcome[] }>(path + "preview", batch)).data.data,
    apply: async (batch: Batch) => (await api.post<{ data: Outcome[] }>(path + "apply", batch)).data.data,
};
