import type { Metadata } from "next";
import { Database, Layers, Wallet } from "lucide-react";
import { CasePage } from "../../_components/case-page";
import { ActivityLogsPage } from "../../_erp/pages/logs";

export const metadata: Metadata = { title: "Activity logs" };

export default function Page() {
    return (
        <CasePage
            slug="activity-logs"
            headline="Who changed this, and what was it before?"
            lede="Every change anyone makes, in one place: who did it, when, to which record, and exactly which fields moved from what to what."
            meta={[
                ["My role", "Design, front end, API"],
                ["Route", "/system/logs"],
                ["Access", "Gated by its own tile"],
            ]}
            demo={<ActivityLogsPage />}
            tryIt="Try a prefixed search like entity:VOUCHER action:UPDATED, switch section tabs, or expand the fee schedule save to see the three heads it changed."
            problemTitle="The answer was in the database, out of reach."
            problem={
                <>
                    <p>Fees, vouchers and staff records change every day, often in bulk.</p>
                    <p>Staff need to answer &ldquo;who changed this, and what was it before?&rdquo; themselves, without asking a developer to query the database.</p>
                </>
            }
            steps={[
                ["Log at the source", "The API writes an entry for each change with the actor, the area of the app, the action and a field-level diff."],
                ["Group bulk work", "A save that touches many records is one parent entry with a child per record, so a bulk edit reads as one event."],
                ["Read it by area", "Tabs split the log into finance, students, HR, setup and system; search, person and action filters narrow it."],
                ["Make fields readable", "Database names like fee_types.amount become plain labels, and times show in the reader's own time zone."],
            ]}
            details={[
                {
                    icon: Database,
                    title: "Paginated on the server",
                    body: "The log stays fast however much history builds up, because pages come from the API rather than the browser.",
                },
                {
                    icon: Wallet,
                    title: "Same data, in context",
                    body: "The same entries power a finance audit drawer on the student fees page, showing one student's history where staff need it.",
                },
                {
                    icon: Layers,
                    title: "Only what really happened",
                    body: "Fee-ledger entries are written after the transaction commits, so a failed save never shows up as a change.",
                },
            ]}
        />
    );
}
