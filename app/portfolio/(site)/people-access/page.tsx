import type { Metadata } from "next";
import { EyeOff, GitMerge, TimerReset } from "lucide-react";
import { CasePage } from "../../_components/case-page";
import { Code } from "../../_components/ui";
import { PeopleAccessPage } from "../../_erp/pages/people-access";

export const metadata: Metadata = { title: "People & Access" };

export default function Page() {
    return (
        <CasePage
            slug="people-access"
            headline="Grant a page, then exactly what someone may do on it"
            lede="People & Access is where an admin creates a person and decides what they can open, what they can do there, and which records they can touch. Every page is split into sub-permissions, and this screen itself is gated on them."
            meta={[
                ["Scope", "Front end, API guards"],
                ["Rolled out to", "40+ pages"],
                ["Pattern", "Role + packs + grants"],
            ]}
            demo={<PeopleAccessPage />}
            tryIt="Open Bilal Ahmed and look at Vouchers: Delete is denied for him even though his pack grants it. Flip it, watch the session preview change, then check the Scope tab."
            problemTitle="All or nothing per page meant over-trusted or locked out."
            problem={
                <>
                    <p>With one permission per page, someone who only needed to look at vouchers could also delete them.</p>
                    <p>The fix had to land page by page without logging anyone out, and without the UI and the API ever disagreeing about who may do what.</p>
                </>
            }
            steps={[
                ["A tile is a page", "Each page is a tile such as finance.vouchers. Under it sit sub-permissions: open, edit, delete, download, regenerate."],
                ["Layers add up", "The base role gives a baseline, access packs add bundles on top, and an explicit grant or deny per tile or sub-permission wins."],
                ["One hook per page", "A small hook like useVouchersAccess() turns those actions into named flags: canDownloadPdf, canSplit."],
                ["The API checks again", "Every route has a @RequireAction guard. The hook decides what to show; the server decides what happens."],
            ]}
            details={[
                {
                    icon: TimerReset,
                    title: "Safe for old sessions",
                    body: "Sign-ins last 90 days, so hooks fail open for a session issued before sub-permissions existed. The API still checks every request.",
                },
                {
                    icon: GitMerge,
                    title: "Mirrors shared routes",
                    body: (
                        <>
                            Where one route serves several pages, the flag copies the server rule exactly: a PDF downloads with <Code>vouchers.download</Code> or{" "}
                            <Code>receive_deposit.print</Code>.
                        </>
                    ),
                },
                {
                    icon: EyeOff,
                    title: "No broken screens",
                    body: "Pages a role cannot open are hidden from the sidebar, and opening one by URL redirects to Home.",
                },
            ]}
        />
    );
}
