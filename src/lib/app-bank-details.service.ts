import api from "./api";

/**
 * TAFSD-774: the IBFT / online transfer accounts the parent app lists on a
 * challan. Global, ordered, SUPER_ADMIN only (the API refuses everyone else,
 * reading included).
 */
export interface IbftAccount {
    /** Stable key for the row; new rows get one here. */
    id: string;
    bank_name: string;
    account_title: string;
    account_number: string;
    iban: string | null;
    branch_code: string | null;
    branch: string | null;
    /** Shown in the app when true. */
    is_active: boolean;
}

type Envelope<T> = { data: T; status: number; message: string };

export const appBankDetailsService = {
    /** Every account, hidden ones included, in the order the app shows them. */
    async list(): Promise<IbftAccount[]> {
        const { data } = await api.get<Envelope<IbftAccount[]>>("/v1/app-config/ibft-accounts/manage");
        return data.data;
    },

    /** Replaces the whole list; the order sent is the order shown. Returns it as saved. */
    async save(accounts: IbftAccount[]): Promise<IbftAccount[]> {
        const { data } = await api.put<Envelope<IbftAccount[]>>("/v1/app-config/ibft-accounts", { accounts });
        return data.data;
    },
};

export function newIbftAccountId(): string {
    return `acc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

/** The API's message, or `fallback`. */
export function bankDetailsErrMsg(err: unknown, fallback: string): string {
    const m = (err as { response?: { data?: { message?: unknown } } })?.response?.data?.message;
    if (Array.isArray(m)) return m.join(", ");
    return typeof m === "string" && m.trim() ? m : fallback;
}
