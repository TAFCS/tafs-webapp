import type { Metadata } from "next";
import { StudentFeesPage } from "../../_erp/pages/student-fees";

export const metadata: Metadata = { title: "Student Overrides" };

export default function Page() {
    return <StudentFeesPage />;
}
