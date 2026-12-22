import type { Metadata } from "next";
import { ActivityLogsPage } from "../../../_erp/pages/logs";

export const metadata: Metadata = { title: "Activity Logs" };

export default function Page() {
    return <ActivityLogsPage />;
}
