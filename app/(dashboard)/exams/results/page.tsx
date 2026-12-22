import { ExamWorklist } from "@/components/exams/ExamWorklist";

export const metadata = { title: "Results" };

export default function ResultsListPage() {
    return <ExamWorklist mode="results" />;
}
