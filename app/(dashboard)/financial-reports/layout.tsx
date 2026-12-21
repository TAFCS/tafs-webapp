import type { ReactNode } from "react";
import { ReportTabGate } from "./_components/report-tab-gate";

export default function FinancialReportsLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <div className="space-y-6">
      <ReportTabGate>{children}</ReportTabGate>
    </div>
  );
}
