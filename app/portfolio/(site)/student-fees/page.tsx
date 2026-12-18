import type { Metadata } from "next";
import { History, Layers, Lock } from "lucide-react";
import { CasePage } from "../../_components/case-page";
import { Code } from "../../_components/ui";
import { StudentFeesPage } from "../../_erp/pages/student-fees";

export const metadata: Metadata = { title: "Student fees" };

export default function Page() {
    return (
        <CasePage
            slug="student-fees"
            headline="One ledger for everything a student owes this year"
            lede="The page accounts staff open most. Every fee for the year, month by month, and the one place a fee can be changed before it goes on a voucher."
            meta={[
                ["My role", "Design, front end, API"],
                ["Commits", "43 on this page"],
                ["Stack", "Next.js · NestJS · Prisma"],
            ]}
            demo={<StudentFeesPage />}
            tryIt="Change a tuition amount and use the arrow keys to move down the grid, then Save schedule. Tick two unissued heads to bundle them, or search another student. Issued months stay locked."
            problemTitle="The schedule is the rule. Almost nobody pays the rule."
            problem={
                <>
                    <p>
                        Each class has a fee schedule, but scholarships, sibling discounts, installment plans and mid-year
                        class changes all bend it for individual students.
                    </p>
                    <p>
                        Those exceptions need one home, and that home has to agree with the vouchers already sent to
                        parents.
                    </p>
                </>
            }
            steps={[
                ["Seed from the schedule", "Opening a student builds the year from their class's fee schedule, so every row starts at the template amount."],
                ["Edit in one draft", "Edits collect in a draft with a running count. Nothing is written until Save; Cancel throws the draft away."],
                ["Lock what is settled", "A fee head on a voucher, paid or not, is read-only here. Fixing it means changing the voucher, which keeps both in step."],
                ["Save as one batch", "The draft goes to one bulk endpoint in a single transaction. Audit entries are written only after it commits."],
            ]}
            details={[
                {
                    icon: Layers,
                    title: "Three amounts, never one",
                    body: "Each row keeps the template amount, the amount after system discounts and the scholarship percentage separately, so any voucher can be explained line by line.",
                },
                {
                    icon: Lock,
                    title: "Held vouchers are visible",
                    body: (
                        <>
                            An <Code>Unreleased</Code> tag marks months whose voucher is held, so staff know parents
                            cannot see it yet.
                        </>
                    ),
                },
                {
                    icon: History,
                    title: "Every change is traceable",
                    body: "Each save lands in a finance audit drawer on the page: who changed which field, from what, to what.",
                },
            ]}
        />
    );
}
