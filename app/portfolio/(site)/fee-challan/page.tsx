import type { Metadata } from "next";
import { Eye, Layers, Stamp } from "lucide-react";
import { CasePage } from "../../_components/case-page";
import { FeeChallanPage } from "../../_erp/pages/fee-challan";

export const metadata: Metadata = { title: "Fee challan" };

export default function Page() {
    return (
        <CasePage
            slug="fee-challan"
            headline="Issue a voucher that is right the first time"
            lede="Pick the months. The page works out what is new, what is still owed from before, and what the parent pays after the due date, then lets you check it before anyone sees it."
            meta={[
                ["My role", "Design, front end, API"],
                ["Commits", "15 on this page"],
                ["Used for", "Single-student vouchers"],
            ]}
            demo={<FeeChallanPage />}
            tryIt="Pick a collection bank and press Preview & generate. Preview a fee date to see the arrears roll in, tick Mark as REVISED, then generate and open the PDF."
            problemTitle="A wrong voucher reaches a parent before anyone notices."
            problem={
                <>
                    <p>
                        A voucher has to combine new months, anything still unpaid from earlier and the late-fee terms, and
                        get all three right every time.
                    </p>
                    <p>Once parents see a wrong voucher the school has to explain it, so staff need a way to check one before it goes out.</p>
                </>
            }
            steps={[
                ["Pick a range", "Choose the months. Only fee heads that are not on a voucher yet are pulled in; issued months cannot be picked twice."],
                ["Arrears are found, not typed", "Anything still owed on earlier vouchers is added as one Arrears line, with the months behind it listed."],
                ["Set the terms", "Due date, late fee, bank account and the revised stamp come from one settings form."],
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
                    body: "Every fee head in the range shows whether it is already generated, paid or held before anything is created.",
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
