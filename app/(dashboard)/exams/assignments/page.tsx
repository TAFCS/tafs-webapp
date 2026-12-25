import { redirect } from "next/navigation";

export default function AssignmentsPage() {
    redirect("/exams/marks?staff=manage");
}
