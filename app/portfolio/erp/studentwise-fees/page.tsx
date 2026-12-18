import type { Metadata } from "next";
import { StudentFeesPage } from "../../_erp/pages/student-fees";

export const metadata: Metadata = { title: "Student Fees" };

export default function Page() {
    return <StudentFeesPage />;
}
