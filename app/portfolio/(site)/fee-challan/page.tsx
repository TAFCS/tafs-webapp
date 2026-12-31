import type { Metadata } from "next";
import { Eye, Layers, Stamp } from "lucide-react";
import { CasePage } from "../../_components/case-page";
import { FeeChallanPage } from "../../_erp/pages/fee-challan";

export const metadata: Metadata = { title: "Single voucher issuance" };

export default function Page() {
    return (
        <CasePage
            slug="fee-challan"
            headline="Issue a voucher that is right the first time"
            lede="Pick the student and the fee dates. The page works out what is new, what is still owed from before, and what the parent pays after the due date, then lets you check it before anyone sees it."
            meta={[
                ["Scope", "Design, front end, API"],
                ["Steps", "3, on one page"],
                ["Used for", "Single-student vouchers"],
            ]}
            demo={<FeeChallanPage />}
            tryIt="Tick Mark as REVISED, press Preview & generate and preview a fee date to see the arrears roll in. Then generate it and check the message before it goes. Search Muhammad Ali Raza to see the PAY IMMEDIATELY rule."
            problemTitle="A wrong voucher reaches a parent before anyone notices."
            problem={
                <>
                    <p>
                        A voucher has to combine new fees, anything still unpaid from earlier and the late-fee terms, and
                        get all three right every time.
                    </p>
                    <p>Once parents see a wrong voucher the school has to explain it, so staff need a way to check one before it goes out.</p>
                </>
            }
            steps={[
                ["Pick a range", "Choose the fee dates to bill. Each one becomes its own voucher, on its own row."],
                ["Arrears are found, not typed", "Anything still owed on earlier vouchers is added under Arrears, line by line, with the month it came from."],
                ["Set the terms", "Bank, dates, late fee, notification and the revised stamp come from one form, then fold away to a summary."],
                ["Hold, then release", "A held voucher exists and prints, but parents cannot see it and get no notification until someone releases it."],
            ]}
            details={[
                {
                    icon: Layers,
                    title: "One settings form, two flows",
                    body: "Issuing a voucher and splitting a partly paid one use the same settings component, so the two can never offer different options.",
                },
                {
                    icon: Eye,
                    title: "Status before you issue",
                    body: "Every fee date in the range shows whether it is already generated, paid or held before anything is created.",
                },
                {
                    icon: Stamp,
                    title: "Corrections are marked",
                    body: "A corrected voucher can carry a REVISED stamp on every copy printed after it, and a reprint can carry a reprint fee.",
                },
            ]}
        />
    );
}
