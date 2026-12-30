import type { Metadata } from "next";
import { StudentDirectoryPage } from "../../../_erp/pages/student-directory";

export const metadata: Metadata = { title: "Student Directory" };

export default function Page() {
    return <StudentDirectoryPage />;
}
