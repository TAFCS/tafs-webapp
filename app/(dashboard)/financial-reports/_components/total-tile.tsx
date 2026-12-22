import { StatCard } from "@/components/ui";

export function TotalTile({ label, value, sub, accent }: {
  label: string;
  value: string;
  sub?: string;
  accent?: boolean;
}) {
  return <StatCard title={label + " · " + value} label={label} value={value} sub={sub} tone={accent ? "peach" : "neutral"} />;
}
