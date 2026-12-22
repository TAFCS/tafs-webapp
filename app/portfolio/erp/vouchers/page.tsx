import type { Metadata } from "next";
import { VouchersPage } from "../../_erp/pages/vouchers";

export const metadata: Metadata = { title: "Vouchers" };

export default function Page() {
    return <VouchersPage />;
}
