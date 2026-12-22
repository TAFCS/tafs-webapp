"use client";

import { usePathname } from "next/navigation";
import { type ReactNode } from "react";
import { PageHeader } from "@/components/ui";
import { ReportNav } from "@/components/reports/report-nav";
import { useFinancialReportsAccess } from "@/hooks/use-financial-reports-access";

export function FinancialHeader({ title, subtitle, actions }: { title: string; subtitle: string; actions?: ReactNode }) {
  const pathname = usePathname();
  const { allowedTabs } = useFinancialReportsAccess();
  const tabs = allowedTabs.map(({ slug, label }) => ({ id: slug, label, href: "/financial-reports/" + slug }));
  return (
    <>
      <PageHeader eyebrow="Finance / Financial reports" title={title} subtitle={subtitle} actions={actions} />
      <ReportNav label="Financial reports" tabs={tabs} active={tabs.find((t) => pathname === t.href || pathname.startsWith(t.href + "/"))?.id ?? ""} />
    </>
  );
}
