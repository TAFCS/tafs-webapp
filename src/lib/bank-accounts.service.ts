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
};

export interface AppIbftBanks {
    bank_ids: number[];
    saved: boolean;
}
