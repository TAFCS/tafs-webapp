import type { Metadata } from "next";
import { KeyRound, ShieldCheck, Stamp } from "lucide-react";
import { CasePage } from "../../_components/case-page";
import { VouchersPage } from "../../_erp/pages/vouchers";

export const metadata: Metadata = { title: "Vouchers" };

export default function Page() {
    return (
        <CasePage
            slug="vouchers"
            headline="Partial payments that still add up"
            lede="Every voucher the school has issued, in one list. Accounts find a voucher, take part of a payment against it, and undo mistakes without breaking the chain of arrears."
            meta={[
                ["My role", "Design, front end, API"],
                ["Commits", "12 on this page"],
                ["Rule enforced", "Delete newest first"],
            ]}
            demo={<VouchersPage />}
            tryIt="Click Split on Hamza Qureshi's partially paid November voucher. Then try to delete one of his older vouchers: only the newest can go."
            problemTitle="A running balance breaks the receipt in the parent's hand."
            problem={
                <>
                    <p>Parents often pay part of a voucher. If the voucher just carries a running balance, the receipt the parent holds no longer matches any voucher in the system.</p>
                    <p>And deleting an old voucher while a newer one carries its arrears forward would leave money pointing at nothing.</p>
                </>
            }
            steps={[
                ["Find the voucher", "Search by name, GR or voucher number, narrowed by status, class and year."],
                ["Split, don't edit", "A partial payment splits the voucher in two: a paid voucher for what came in and a new balance voucher for the rest, each with its own PDF."],
                ["Choose what the balance does", "The balance can go out to parents straight away or be held until someone releases it."],
                ["Delete newest first", "Only a student's most recent voucher can be deleted. Its fee heads go back to Not issued for the next voucher."],
            ]}
            details={[
                {
                    icon: ShieldCheck,
                    title: "The API enforces the order",
                    body: "Deleting anything but the newest voucher is refused by the server. The disabled button only says why.",
                },
                {
                    icon: KeyRound,
                    title: "Each action has a permission",
                    body: "Download, regenerate, split and bulk export are gated separately, so a role can view vouchers without changing them.",
                },
                {
                    icon: Stamp,
                    title: "Reprints are accounted for",
                    body: "A reprint can carry a reprint fee, and a corrected voucher prints a REVISED stamp on every later copy.",
                },
            ]}
        />
    );
}
