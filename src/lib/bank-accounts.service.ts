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
     * TAFSD-774: which banks the parent app lists under IBFT / Online Transfer
     * Details on a challan. SUPER_ADMIN only (the API refuses everyone else).
     * `saved` is false until a super admin first changes it; until then the
     * default bank is shown.
     */
    async getAppBanks(): Promise<AppIbftBanks> {
        const { data } = await api.get<ApiEnvelope<AppIbftBanks>>("/v1/app-config/app-ibft-banks");
        return data.data;
    },

    async setAppBanks(bankIds: number[]): Promise<AppIbftBanks> {
        const { data } = await api.put<ApiEnvelope<AppIbftBanks>>("/v1/app-config/app-ibft-banks", { bank_ids: bankIds });
        return data.data;
    },

    /**
     * TAFSD-803: how parents pay a challan in the app, in three parts (at a
     * UBL branch, the UBL app by CC number, other banks by 1Bill number).
     * SUPER_ADMIN only. Null means the part is hidden in the app.
     */
    async getPaymentSteps(): Promise<PaymentSteps> {
        const { data } = await api.get<ApiEnvelope<PaymentSteps>>("/v1/app-config/payment-steps/manage");
        return data.data;
    },

    async setPaymentSteps(steps: { branch_steps: string; ubl_steps: string; other_bank_steps: string }): Promise<PaymentSteps> {
        const { data } = await api.put<ApiEnvelope<PaymentSteps>>("/v1/app-config/payment-steps", steps);
        return data.data;
    },
};

export interface PaymentSteps {
    branch_steps: string | null;
    ubl_steps: string | null;
    other_bank_steps: string | null;
}

export interface AppIbftBanks {
    bank_ids: number[];
    saved: boolean;
}
