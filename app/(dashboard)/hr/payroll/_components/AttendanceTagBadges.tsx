"use client";

import { AlertTriangle, Repeat, UserMinus, UserPlus, Wallet, WifiOff } from "lucide-react";
import { AttendanceLineBase } from "@/lib/hr.service";
import { shortDate, tenureSummary } from "../../_shared/cycle-tenure";

type Tone = "muted" | "notMapped" | "noPunches" | "joined" | "left";

interface Badge {
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  tone: Tone;
  title?: string;
}

interface Props {
  line: Pick<AttendanceLineBase, "has_salary" | "is_mapped" | "has_punches" | "tenure">;
  className?: string;
}

const TONE_CLASSES: Record<Tone, string> = {
  muted: "bg-fill text-ink-3",
  // Not mapped to a schedule at all — amber, distinct from the red "no punches" case.
  notMapped: "bg-warn-tint text-warn",
  // Mapped but nothing recorded — rose, since this is the more actionable/urgent gap.
  noPunches: "bg-bad-tint text-bad",
  // Mid-cycle joiner / leaver — informational, not a problem to fix.
  joined: "bg-ok-tint text-ok",
  left: "bg-fill text-ink-2",
};

/**
 * "No Salary" is always muted — per product intent, attendance doesn't
 * matter for unpaid profiles, this is just a data-completeness marker.
 * "Not Mapped" / "No Punches" escalate to their own colors specifically when the
 * employee HAS a salary, since missing attendance then directly affects payroll.
 */
export function AttendanceTagBadges({ line, className }: Props) {
  const { has_salary, is_mapped, has_punches, tenure } = line;

  const badges: Badge[] = [];
  // Joined / left inside the cycle first: it explains why the row has fewer
  // counted days, and why the other tags may look the way they do.
  if (tenure) {
    const title = tenureSummary(tenure);
    if (tenure.rejoined) {
      const rejoinedOn = tenure.windows[tenure.windows.length - 1].start;
      badges.push({ label: `Rejoined ${shortDate(rejoinedOn)}`, icon: Repeat, tone: "joined", title });
    } else if (tenure.joined_on) {
      badges.push({ label: `Joined ${shortDate(tenure.joined_on)}`, icon: UserPlus, tone: "joined", title });
    }
    if (tenure.left_on) badges.push({ label: `Left ${shortDate(tenure.left_on)}`, icon: UserMinus, tone: "left", title });
  }
  if (!has_salary) badges.push({ label: "No salary", icon: Wallet, tone: "muted" });
  if (!is_mapped) badges.push({ label: "Not mapped", icon: WifiOff, tone: has_salary ? "notMapped" : "muted" });
  else if (!has_punches) badges.push({ label: "No punches", icon: AlertTriangle, tone: has_salary ? "noPunches" : "muted" });

  if (badges.length === 0) return null;

  return (
    <div className={`flex flex-wrap items-center gap-1 ${className ?? ""}`}>
      {badges.map((b) => (
        <span
          key={b.label}
          title={b.title}
          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[11px] font-medium whitespace-nowrap ${TONE_CLASSES[b.tone]}`}
        >
          <b.icon className="h-2.5 w-2.5 shrink-0" />
          {b.label}
        </span>
      ))}
    </div>
  );
}
