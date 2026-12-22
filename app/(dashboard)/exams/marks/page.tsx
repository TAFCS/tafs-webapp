import { ExamWorklist } from "@/components/exams/ExamWorklist";

export const metadata = { title: "Marks" };

export default function MarksListPage() {
    return <ExamWorklist mode="marking" />;
}
