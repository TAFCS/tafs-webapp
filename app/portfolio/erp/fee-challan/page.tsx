import type { Metadata } from "next";
import { FeeChallanPage } from "../../_erp/pages/fee-challan";

export const metadata: Metadata = { title: "Single Voucher Issuance" };

export default function Page() {
    return <FeeChallanPage />;
}
