import { ExamAccessGate } from "@/components/exams/ExamAccessGate";
import type { Metadata } from "next";
export const metadata: Metadata = { title: "Exams" };
export default function Layout({ children }: { children: React.ReactNode }) {
  return <ExamAccessGate>{children}</ExamAccessGate>;
}
