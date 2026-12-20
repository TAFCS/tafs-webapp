import api from "./api";

export interface BankAccount {
    id: number;
    account_title: string;
    account_number: string;
    bank_name: string;
    branch_code?: string;
    bank_address?: string;
    iban?: string;
    is_default?: boolean;
}

interface ApiEnvelope<T> {
    data: T;
    status: number;
    message: string;
}

export const bankAccountsService = {
    async getAll(): Promise<BankAccount[]> {
        const { data } = await api.get<ApiEnvelope<BankAccount[]>>("/v1/bank-accounts");
        return data.data;
    },

    async getOne(id: number): Promise<BankAccount> {
        const { data } = await api.get<ApiEnvelope<BankAccount>>(`/v1/bank-accounts/${id}`);
        return data.data;
    },

    async create(payload: Omit<BankAccount, "id">): Promise<BankAccount> {
        const { data } = await api.post<ApiEnvelope<BankAccount>>("/v1/bank-accounts", payload);
        return data.data;
    },

    async update(id: number, payload: Partial<Omit<BankAccount, "id">>): Promise<BankAccount> {
        const { data } = await api.patch<ApiEnvelope<BankAccount>>(`/v1/bank-accounts/${id}`, payload);
        return data.data;
    },

    async delete(id: number): Promise<void> {
        await api.delete(`/v1/bank-accounts/${id}`);
    },

    /**
     * TAFSD-803: each bank's "Show in app" switch and payment steps, keyed by
     * bank id. A challan in the parent app shows only its own bank's steps.
     * SUPER_ADMIN only (the API refuses everyone else).
     */
    async getBankPaySteps(): Promise<Record<string, BankPaySteps & { saved: boolean }>> {
        const { data } = await api.get<ApiEnvelope<Record<string, BankPaySteps & { saved: boolean }>>>("/v1/app-config/bank-pay-steps");
        return data.data;
    },

    async setBankPaySteps(bankId: number, steps: BankPaySteps): Promise<BankPaySteps & { saved: boolean }> {
        // Only the settings: the API refuses anything else (e.g. the `saved` flag it sent).
        const body: BankPaySteps = {
            show_in_app: steps.show_in_app,
            branch_steps: steps.branch_steps,
            branch_number: steps.branch_number,
            app_steps: steps.app_steps,
            app_number: steps.app_number,
            other_bank_steps: steps.other_bank_steps,
            other_bank_number: steps.other_bank_number,
        };
        const { data } = await api.put<ApiEnvelope<BankPaySteps & { saved: boolean }>>(`/v1/app-config/bank-pay-steps/${bankId}`, body);
        return data.data;
    },
};

/** Which of the student's numbers shows under a part, with a copy button. */
export type PayNumberKind = "none" | "cc" | "ubl_1bill" | "challan";

export interface BankPaySteps {
    show_in_app: boolean;
    branch_steps: string;
    branch_number: PayNumberKind;
    app_steps: string;
    app_number: PayNumberKind;
    other_bank_steps: string;
    other_bank_number: PayNumberKind;
}
