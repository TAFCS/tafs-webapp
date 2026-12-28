"use client";

import { useState, useEffect, useCallback } from "react";
import {
  Bell,
  Save,
  Loader2,
  RotateCcw,
  ChevronDown,
  ChevronRight,
  Banknote,
  Fingerprint,
  CalendarDays,
  Briefcase,
  ClipboardCheck,
  Wallet,
  MessageSquare,
  ShieldAlert,
  Power,
  Play,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import api from "@/lib/api";
import toast from "react-hot-toast";
import { useAuthState } from "@/context/AuthContext";
import { useNotificationTemplatesAccess } from "@/hooks/use-notification-templates-access";
import { VideoDemoModal } from "@/components/VideoDemoModal";
import { fillNotice } from "@/lib/app-notice";
import { noticeExamples } from "./_lib/notice-examples";

const DEFAULT_NOTIFICATION_TEMPLATES_DEMO_VIDEO_URL =
  "https://tafs-assets.sgp1.cdn.digitaloceanspaces.com/demos/notification-templates/notification-templates-demo.mp4";

const notificationTemplatesDemoVideoUrl =
  process.env.NEXT_PUBLIC_NOTIFICATION_TEMPLATES_DEMO_VIDEO_URL?.trim() ||
  DEFAULT_NOTIFICATION_TEMPLATES_DEMO_VIDEO_URL;

// ---------------------------------------------------------------------------
// Template registry — single source of truth for keys, labels, defaults & vars
// ---------------------------------------------------------------------------

interface TemplateDef {
  key: string;
  label: string;
  audience: "Parent" | "Staff";
  field: "title" | "body";
  defaultValue: string;
  variables: string[];
}

interface TemplateGroup {
  id: string;
  label: string;
  icon: React.ElementType;
  templates: TemplateDef[];
}

const TEMPLATE_GROUPS: TemplateGroup[] = [
  {
    id: "fees",
    label: "Fee Notifications",
    icon: Banknote,
    templates: [
      { key: "notif_fee_issued_title", label: "Fee Issued", audience: "Parent", field: "title", defaultValue: "School Fees: {month}", variables: ["month"] },
      { key: "notif_fee_issued_body", label: "Fee Issued", audience: "Parent", field: "body", defaultValue: "Please pay {student_name}'s {month} school fees by {due_date}.", variables: ["student_name", "month", "due_date"] },

      { key: "notif_fee_due_3d_title", label: "Due Reminder (3 days)", audience: "Parent", field: "title", defaultValue: "Fee Reminder: {month}", variables: ["month"] },
      { key: "notif_fee_due_3d_body", label: "Due Reminder (3 days)", audience: "Parent", field: "body", defaultValue: "{student_name}'s {month} school fees are due on {due_date}. Please pay on time to avoid late charges.", variables: ["student_name", "month", "due_date"] },
      { key: "notif_fee_due_2d_title", label: "Due Reminder (2 days)", audience: "Parent", field: "title", defaultValue: "Fee Reminder: {month}", variables: ["month"] },
      { key: "notif_fee_due_2d_body", label: "Due Reminder (2 days)", audience: "Parent", field: "body", defaultValue: "{student_name}'s {month} school fees are due on {due_date}. Please pay on time to avoid late charges.", variables: ["student_name", "month", "due_date"] },
      { key: "notif_fee_due_1d_title", label: "Due Reminder (1 day)", audience: "Parent", field: "title", defaultValue: "Fee Reminder: {month}", variables: ["month"] },
      { key: "notif_fee_due_1d_body", label: "Due Reminder (1 day)", audience: "Parent", field: "body", defaultValue: "{student_name}'s {month} school fees are due on {due_date}. Please pay on time to avoid late charges.", variables: ["student_name", "month", "due_date"] },

      { key: "notif_fee_overdue_title", label: "Fee Overdue", audience: "Parent", field: "title", defaultValue: "Fee Overdue: {month}", variables: ["month"] },
      { key: "notif_fee_overdue_body", label: "Fee Overdue", audience: "Parent", field: "body", defaultValue: "{student_name}'s {month} school fees were due on {due_date} and are now overdue. Please pay as soon as possible.", variables: ["student_name", "month", "due_date"] },

      { key: "notif_fee_expiry_3d_title", label: "Expiry Reminder (3 days)", audience: "Parent", field: "title", defaultValue: "Payment Deadline Approaching", variables: [] },
      { key: "notif_fee_expiry_3d_body", label: "Expiry Reminder (3 days)", audience: "Parent", field: "body", defaultValue: "{student_name}'s outstanding school fees must be paid by {expiry_date}. Please settle the balance soon.", variables: ["student_name", "expiry_date"] },
      { key: "notif_fee_expiry_2d_title", label: "Expiry Reminder (2 days)", audience: "Parent", field: "title", defaultValue: "Payment Deadline Approaching", variables: [] },
      { key: "notif_fee_expiry_2d_body", label: "Expiry Reminder (2 days)", audience: "Parent", field: "body", defaultValue: "{student_name}'s outstanding school fees must be paid by {expiry_date}. Please settle the balance soon.", variables: ["student_name", "expiry_date"] },
      { key: "notif_fee_expiry_1d_title", label: "Expiry Reminder (1 day)", audience: "Parent", field: "title", defaultValue: "Payment Deadline Approaching", variables: [] },
      { key: "notif_fee_expiry_1d_body", label: "Expiry Reminder (1 day)", audience: "Parent", field: "body", defaultValue: "{student_name}'s outstanding school fees must be paid by {expiry_date}. Please settle the balance soon.", variables: ["student_name", "expiry_date"] },

      // TAFSD-612: sent when an extracurricular voucher is issued (single, bulk or reissue). Defaults mirror ec-voucher-notify.service.ts.
      { key: "notif_ec_fee_issued_title", label: "Extracurricular Voucher Issued", audience: "Parent", field: "title", defaultValue: "Extracurricular Fee Voucher", variables: ["student_name", "charges", "amount", "expiry_date", "voucher_number"] },
      { key: "notif_ec_fee_issued_body", label: "Extracurricular Voucher Issued", audience: "Parent", field: "body", defaultValue: "{student_name}'s extracurricular voucher for {charges} is ready: Rs {amount}, valid till {expiry_date}.", variables: ["student_name", "charges", "amount", "expiry_date", "voucher_number"] },

      // TAFSD-384: sent by "Notify through app" on the Defaulters report. Defaults mirror defaulter-notify.service.ts.
      { key: "notif_fee_defaulter_title", label: "Fee Defaulter Notice", audience: "Parent", field: "title", defaultValue: "Outstanding School Fees", variables: ["student_name", "gr_number", "class_name", "campus_name"] },
      { key: "notif_fee_defaulter_body", label: "Fee Defaulter Notice", audience: "Parent", field: "body", defaultValue: "Dear Parent, {student_name} ({gr_number}, {class_name}) has outstanding school fees of {outstanding_amount}, pending since {oldest_month}. Please clear the balance at the earliest. If you have already paid, please ignore this notice.", variables: ["student_name", "gr_number", "class_name", "campus_name", "outstanding_amount", "arrears_amount", "late_fee_amount", "months_behind", "oldest_month"] },

      // TAFSD-729: posted to a held family's app when the month's voucher Run is closed. Defaults mirror voucher-runs.service.ts.
      { key: "notif_voucher_run_held_title", label: "Voucher Held (Run)", audience: "Parent", field: "title", defaultValue: "{month} fee voucher on hold", variables: ["month", "student_name"] },
      { key: "notif_voucher_run_held_body", label: "Voucher Held (Run)", audience: "Parent", field: "body", defaultValue: "Dear Parent, {month} fee vouchers have been issued, but {student_name}'s voucher is on hold because of an unpaid balance of {amount} (voucher {voucher_number}). Please clear it; the {month} voucher will be issued as soon as the payment is received.", variables: ["month", "student_name", "gr_number", "amount", "voucher_number"] },
    ],
  },
  {
    id: "attendance",
    label: "Attendance Notifications",
    icon: Fingerprint,
    templates: [
      { key: "notif_attend_arrived_title", label: "Arrived at School", audience: "Parent", field: "title", defaultValue: "Arrived at School", variables: [] },
      { key: "notif_attend_arrived_body", label: "Arrived at School", audience: "Parent", field: "body", defaultValue: "{student_name} has arrived at TAFS at {time}", variables: ["student_name", "time"] },
      { key: "notif_attend_late_title", label: "Arrived Late", audience: "Parent", field: "title", defaultValue: "Arrived Late", variables: [] },
      { key: "notif_attend_late_body", label: "Arrived Late", audience: "Parent", field: "body", defaultValue: "{student_name} has arrived late at TAFS at {time}", variables: ["student_name", "time"] },
      { key: "notif_attend_left_title", label: "Left School", audience: "Parent", field: "title", defaultValue: "Left School", variables: [] },
      { key: "notif_attend_left_body", label: "Left School", audience: "Parent", field: "body", defaultValue: "{student_name} has left TAFS at {time}", variables: ["student_name", "time"] },
      { key: "notif_class_timings_title", label: "School Timings Updated", audience: "Parent", field: "title", defaultValue: "School Timings Updated", variables: [] },
      { key: "notif_class_timings_body", label: "School Timings Updated", audience: "Parent", field: "body", defaultValue: "{class_name} at {campus_name} will run from {start_time} to {end_time}, effective {effective_from}.", variables: ["class_name", "campus_name", "start_time", "end_time", "effective_from", "effective_to"] },
    ],
  },
  {
    id: "calendar",
    label: "Calendar Notifications",
    icon: CalendarDays,
    templates: [
      { key: "notif_holiday_title", label: "Holiday", audience: "Parent", field: "title", defaultValue: "School Closed", variables: [] },
      { key: "notif_holiday_body", label: "Holiday", audience: "Parent", field: "body", defaultValue: "{student_name} — TAFS is closed on {date} for {description}.", variables: ["student_name", "date", "description"] },
      // TAFSD-854: one alert for a holiday over several days. Defaults mirror calendar-notification.service.ts.
      { key: "notif_holiday_range_title", label: "Holiday (Several Days)", audience: "Parent", field: "title", defaultValue: "School Closed", variables: ["student_name", "from_date", "to_date", "description"] },
      { key: "notif_holiday_range_body", label: "Holiday (Several Days)", audience: "Parent", field: "body", defaultValue: "{student_name} — TAFS is closed from {from_date} to {to_date} for {description}.", variables: ["student_name", "from_date", "to_date", "description"] },
      { key: "notif_day_off_title", label: "Scheduled Day Off", audience: "Parent", field: "title", defaultValue: "Scheduled Day Off", variables: [] },
      { key: "notif_day_off_body", label: "Scheduled Day Off", audience: "Parent", field: "body", defaultValue: "{student_name} — TAFS is closed on {date} (weekend).", variables: ["student_name", "date"] },
      { key: "notif_school_open_title", label: "School Open", audience: "Parent", field: "title", defaultValue: "School Open", variables: [] },
      { key: "notif_school_open_body", label: "School Open", audience: "Parent", field: "body", defaultValue: "{student_name} — TAFS will be open on {date}.", variables: ["student_name", "date"] },
    ],
  },
  {
    id: "staff_attendance",
    label: "Staff Attendance Notifications",
    icon: Fingerprint,
    templates: [
      { key: "notif_staff_attend_arrived_title", label: "Checked In", audience: "Staff", field: "title", defaultValue: "Checked In", variables: [] },
      { key: "notif_staff_attend_arrived_body", label: "Checked In", audience: "Staff", field: "body", defaultValue: "You checked in at {time}", variables: ["time"] },
      { key: "notif_staff_attend_late_title", label: "Checked In Late", audience: "Staff", field: "title", defaultValue: "Checked In Late", variables: [] },
      { key: "notif_staff_attend_late_body", label: "Checked In Late", audience: "Staff", field: "body", defaultValue: "You checked in late at {time}", variables: ["time"] },
      { key: "notif_staff_attend_left_title", label: "Checked Out", audience: "Staff", field: "title", defaultValue: "Checked Out", variables: [] },
      { key: "notif_staff_attend_left_body", label: "Checked Out", audience: "Staff", field: "body", defaultValue: "You checked out at {time}", variables: ["time"] },
    ],
  },
  {
    id: "staff",
    label: "Staff Schedule Notifications",
    icon: Briefcase,
    templates: [
      { key: "notif_staff_saturday_title", label: "Saturday Schedule", audience: "Staff", field: "title", defaultValue: "Working Saturday Notice", variables: ["month"] },
      { key: "notif_staff_saturday_body", label: "Saturday Schedule", audience: "Staff", field: "body", defaultValue: "You are required to attend school on the following Saturday(s) in {month}: {date_list}. {attendance_note}", variables: ["month", "date_list", "attendance_note"] },
      { key: "notif_staff_saturday_broadcast_title", label: "Saturday Schedule Updated (campus notice)", audience: "Staff", field: "title", defaultValue: "Mandatory Saturday Attendance — {month}", variables: ["month"] },
      { key: "notif_staff_saturday_broadcast_body", label: "Saturday Schedule Updated (campus notice)", audience: "Staff", field: "body", defaultValue: "Saturday attendance schedules for {month} have been updated. Please check your assigned dates in the employee app.", variables: ["month"] },
      { key: "notif_staff_saturday_clash_title", label: "Saturday Over a Day Off", audience: "Staff", field: "title", defaultValue: "Attendance Required Despite Day Off", variables: [] },
      { key: "notif_staff_saturday_clash_body", label: "Saturday Over a Day Off", audience: "Staff", field: "body", defaultValue: "You have a day off marked for {dates}, but a mandatory Saturday assignment takes priority — please check in as usual.", variables: ["dates"] },
      { key: "notif_staff_saturday_removed_title", label: "Saturday Cancelled", audience: "Staff", field: "title", defaultValue: "Saturday Attendance Cancelled", variables: [] },
      { key: "notif_staff_saturday_removed_body", label: "Saturday Cancelled", audience: "Staff", field: "body", defaultValue: "You're no longer required to attend on {date} — this Saturday has been removed from your schedule.", variables: ["date"] },
      { key: "notif_staff_day_off_title", label: "Day Off Marked", audience: "Staff", field: "title", defaultValue: "Day Off Marked", variables: [] },
      { key: "notif_staff_day_off_body", label: "Day Off Marked", audience: "Staff", field: "body", defaultValue: "You're marked off on {date} for {description}. Your attendance will show as Excused — no action needed.", variables: ["date", "description"] },
      { key: "notif_staff_working_day_title", label: "Working Day Notice", audience: "Staff", field: "title", defaultValue: "Working Day Notice", variables: [] },
      { key: "notif_staff_working_day_body", label: "Working Day Notice", audience: "Staff", field: "body", defaultValue: "You're required to attend on {date} ({description}) — this day has been changed to a working day.", variables: ["date", "description"] },
      { key: "notif_staff_day_off_cancelled_title", label: "Day Off Cancelled", audience: "Staff", field: "title", defaultValue: "Day Off Cancelled", variables: [] },
      { key: "notif_staff_day_off_cancelled_body", label: "Day Off Cancelled", audience: "Staff", field: "body", defaultValue: "The day off on {date} has been cancelled — you're now expected to attend as normal.", variables: ["date"] },
      { key: "notif_staff_shift_changed_title", label: "Hours Changed", audience: "Staff", field: "title", defaultValue: "Schedule Update for {date}", variables: ["date"] },
      { key: "notif_staff_shift_changed_body", label: "Hours Changed", audience: "Staff", field: "body", defaultValue: "Your hours on {date} have been changed: {change}.", variables: ["date", "change"] },
      { key: "notif_staff_shift_removed_title", label: "Hours Change Removed", audience: "Staff", field: "title", defaultValue: "Schedule Update for {date}", variables: ["date"] },
      { key: "notif_staff_shift_removed_body", label: "Hours Change Removed", audience: "Staff", field: "body", defaultValue: "Your schedule change for {date} has been removed — your normal hours apply.", variables: ["date"] },
    ],
  },
  {
    id: "leave_objections",
    label: "Leave & Objection Notifications",
    icon: ClipboardCheck,
    templates: [
      { key: "notif_staff_leave_approved_title", label: "Leave Approved", audience: "Staff", field: "title", defaultValue: "Leave request approved", variables: [] },
      { key: "notif_staff_leave_approved_body", label: "Leave Approved", audience: "Staff", field: "body", defaultValue: "Your {leave_type} request for {dates} was {decision}.", variables: ["leave_type", "dates", "decision"] },
      { key: "notif_staff_leave_rejected_title", label: "Leave Rejected", audience: "Staff", field: "title", defaultValue: "Leave request rejected", variables: [] },
      { key: "notif_staff_leave_rejected_body", label: "Leave Rejected", audience: "Staff", field: "body", defaultValue: "Your {leave_type} request for {dates} was rejected.{reason_clause}", variables: ["leave_type", "dates", "reason", "reason_clause"] },
      { key: "notif_staff_leave_revoked_title", label: "Leave Revoked", audience: "Staff", field: "title", defaultValue: "Leave request revoked", variables: [] },
      { key: "notif_staff_leave_revoked_body", label: "Leave Revoked", audience: "Staff", field: "body", defaultValue: "Your approved {leave_type} for {dates} was revoked.{reason_clause}", variables: ["leave_type", "dates", "reason", "reason_clause"] },
      { key: "notif_staff_leave_new_title", label: "New Leave Request (to approvers)", audience: "Staff", field: "title", defaultValue: "New leave request", variables: [] },
      { key: "notif_staff_leave_new_body", label: "New Leave Request (to approvers)", audience: "Staff", field: "body", defaultValue: "{employee_name} submitted {leave_type} starting {date}", variables: ["employee_name", "leave_type", "date"] },
      { key: "notif_staff_objection_accepted_title", label: "Objection Accepted", audience: "Staff", field: "title", defaultValue: "Attendance objection accepted", variables: [] },
      { key: "notif_staff_objection_accepted_body", label: "Objection Accepted", audience: "Staff", field: "body", defaultValue: "Your attendance objection for {date} was accepted.{note_clause}", variables: ["date", "note", "note_clause"] },
      { key: "notif_staff_objection_rejected_title", label: "Objection Rejected", audience: "Staff", field: "title", defaultValue: "Attendance objection rejected", variables: [] },
      { key: "notif_staff_objection_rejected_body", label: "Objection Rejected", audience: "Staff", field: "body", defaultValue: "Your attendance objection for {date} was rejected.{note_clause}", variables: ["date", "note", "note_clause"] },
      { key: "notif_staff_objection_new_title", label: "New Objection (to reviewers)", audience: "Staff", field: "title", defaultValue: "Attendance objection filed", variables: [] },
      { key: "notif_staff_objection_new_body", label: "New Objection (to reviewers)", audience: "Staff", field: "body", defaultValue: "{employee_name} filed an objection for {date}", variables: ["employee_name", "date"] },
    ],
  },
  {
    id: "payroll",
    label: "Payroll Notifications",
    icon: Wallet,
    templates: [
      { key: "notif_staff_payroll_finalized_title", label: "Payroll Finalized", audience: "Staff", field: "title", defaultValue: "Payroll finalized", variables: [] },
      { key: "notif_staff_payroll_finalized_body", label: "Payroll Finalized", audience: "Staff", field: "body", defaultValue: "Your payroll for {period} has been finalized.", variables: ["period"] },
      { key: "notif_staff_payroll_settled_title", label: "Salary Settled", audience: "Staff", field: "title", defaultValue: "Salary settled", variables: [] },
      { key: "notif_staff_payroll_settled_body", label: "Salary Settled", audience: "Staff", field: "body", defaultValue: "Your salary for {period} has been settled. Please check your bank account.", variables: ["period"] },
      { key: "notif_staff_payroll_part_paid_title", label: "Salary Partly Paid", audience: "Staff", field: "title", defaultValue: "Salary partly paid", variables: [] },
      { key: "notif_staff_payroll_part_paid_body", label: "Salary Partly Paid", audience: "Staff", field: "body", defaultValue: "Part of your salary for {period} has been paid. Your payslip shows the balance.", variables: ["period"] },
    ],
  },
  {
    id: "profile",
    label: "Profile Update Notifications",
    icon: Bell,
    templates: [
      { key: "notif_profile_approved_title", label: "Profile Approved", audience: "Parent", field: "title", defaultValue: "Profile Update Approved", variables: [] },
      { key: "notif_profile_approved_body", label: "Profile Approved", audience: "Parent", field: "body", defaultValue: "Your profile change request has been approved and synced successfully.", variables: [] },
      { key: "notif_profile_rejected_title", label: "Profile Rejected", audience: "Parent", field: "title", defaultValue: "Profile Update Rejected", variables: [] },
      { key: "notif_profile_rejected_body", label: "Profile Rejected", audience: "Parent", field: "body", defaultValue: "Your profile change request has been rejected.{reason_clause}", variables: ["comment", "reason_clause"] },
    ],
  },
  {
    id: "notices_tickets",
    label: "Notice & Support Ticket Notifications",
    icon: MessageSquare,
    templates: [
      { key: "notif_staff_notice_approved_title", label: "Notice Approved (to author)", audience: "Staff", field: "title", defaultValue: "Your {kind} was approved", variables: ["kind"] },
      { key: "notif_staff_notice_approved_body", label: "Notice Approved (to author)", audience: "Staff", field: "body", defaultValue: "\"{label}\" was approved and is now live.", variables: ["kind", "label"] },
      { key: "notif_staff_notice_approved_scheduled_title", label: "Scheduled Notice Approved (to author)", audience: "Staff", field: "title", defaultValue: "Your {kind} was approved", variables: ["kind"] },
      { key: "notif_staff_notice_approved_scheduled_body", label: "Scheduled Notice Approved (to author)", audience: "Staff", field: "body", defaultValue: "\"{label}\" was approved and goes out {time}.", variables: ["kind", "label", "time"] },
      { key: "notif_staff_notice_rejected_title", label: "Notice Rejected (to author)", audience: "Staff", field: "title", defaultValue: "Your {kind} was not approved", variables: ["kind"] },
      { key: "notif_staff_notice_rejected_body", label: "Notice Rejected (to author)", audience: "Staff", field: "body", defaultValue: "\"{label}\" was not approved. Reason: {reason}", variables: ["kind", "label", "reason"] },
      { key: "notif_staff_notice_edited_title", label: "Notice Edited (to author)", audience: "Staff", field: "title", defaultValue: "Your {kind} was edited", variables: ["kind"] },
      { key: "notif_staff_notice_edited_body", label: "Notice Edited (to author)", audience: "Staff", field: "body", defaultValue: "\"{label}\" was edited by {changed_by}. Open it to see what changed.", variables: ["kind", "label", "changed_by"] },
      { key: "notif_staff_ticket_new_title", label: "New Support Ticket", audience: "Staff", field: "title", defaultValue: "New support ticket", variables: [] },
      { key: "notif_staff_ticket_new_body", label: "New Support Ticket", audience: "Staff", field: "body", defaultValue: "{summary}", variables: ["summary"] },
      { key: "notif_staff_ticket_moved_to_you_title", label: "Ticket Moved to You", audience: "Staff", field: "title", defaultValue: "Support ticket moved to you", variables: [] },
      { key: "notif_staff_ticket_moved_to_you_body", label: "Ticket Moved to You", audience: "Staff", field: "body", defaultValue: "{summary}", variables: ["summary"] },
      { key: "notif_staff_ticket_moved_to_desk_title", label: "Ticket Moved to a Desk", audience: "Staff", field: "title", defaultValue: "Support ticket moved to {desk}", variables: ["desk"] },
      { key: "notif_staff_ticket_moved_to_desk_body", label: "Ticket Moved to a Desk", audience: "Staff", field: "body", defaultValue: "{summary}", variables: ["desk", "summary"] },
      { key: "notif_ticket_closed_title", label: "Query Closed", audience: "Parent", field: "title", defaultValue: "Query closed", variables: [] },
      { key: "notif_ticket_closed_body", label: "Query Closed", audience: "Parent", field: "body", defaultValue: "Your support query{topic_clause} has been closed.", variables: ["topic", "topic_clause"] },
    ],
  },
];

const ALL_TEMPLATE_KEYS = TEMPLATE_GROUPS.flatMap((g) =>
  g.templates.map((t) => t.key),
);

function getDisabledKeys(): string[] {
  const keys: string[] = [];
  for (const g of TEMPLATE_GROUPS) {
    const used = new Set<string>();
    for (const t of g.templates) {
      if (used.has(t.key) || t.field !== "title") continue;
      keys.push(t.key.replace(/_title$/, "_disabled"));
      used.add(t.key);
    }
  }
  return keys;
}

const ALL_DISABLED_KEYS = getDisabledKeys();

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function getDefaultMap(): Record<string, string> {
  const map: Record<string, string> = {};
  for (const g of TEMPLATE_GROUPS) {
    for (const t of g.templates) {
      map[t.key] = t.defaultValue;
    }
  }
  return map;
}

function findUnknownVars(value: string, knownVars: string[]): string[] {
  const found = [...value.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
  return found.filter((v) => !knownVars.includes(v));
}

// ---------------------------------------------------------------------------
// Page component
// ---------------------------------------------------------------------------

export default function NotificationTemplatesPage() {
  const access = useNotificationTemplatesAccess();
  const { user } = useAuthState();
  const defaults = getDefaultMap();

  const canView = access.can("view");
  const canEdit = access.can("edit");

  const [values, setValues] = useState<Record<string, string>>({ ...defaults });
  const [saved, setSaved] = useState<Record<string, string>>({ ...defaults });
  const [disabledMap, setDisabledMap] = useState<Record<string, boolean>>({});
  const [savedDisabledMap, setSavedDisabledMap] = useState<Record<string, boolean>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(
    new Set(),
  );
  const [isDemoOpen, setIsDemoOpen] = useState(false);

  const fetchConfigs = useCallback(async () => {
    if (!canView) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    try {
      const { data } = await api.get("/v1/app-config");
      const configList: { key: string; value: string }[] = data?.data || [];
      const configMap: Record<string, string> = {};
      const disabledState: Record<string, boolean> = {};
      for (const cfg of configList) {
        if (ALL_TEMPLATE_KEYS.includes(cfg.key)) {
          configMap[cfg.key] = cfg.value;
        }
        if (ALL_DISABLED_KEYS.includes(cfg.key)) {
          disabledState[cfg.key] = cfg.value === "true";
        }
      }
      const merged = { ...defaults, ...configMap };
      setValues(merged);
      setSaved(merged);
      setDisabledMap({ ...disabledState });
      setSavedDisabledMap({ ...disabledState });
    } catch {
      toast.error("Failed to load notification templates");
    } finally {
      setIsLoading(false);
    }
  }, [canView]);

  useEffect(() => {
    fetchConfigs();
  }, [fetchConfigs]);

  const dirtyKeys = new Set(
    Object.keys(values).filter((k) => values[k] !== saved[k]),
  );
  const dirtyDisabledKeys = new Set(
    ALL_DISABLED_KEYS.filter((k) => !!disabledMap[k] !== !!savedDisabledMap[k]),
  );
  const dirtyCount = dirtyKeys.size + dirtyDisabledKeys.size;

  const toggleGroup = (id: string) => {
    setExpandedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleChange = (key: string, value: string) => {
    setValues((prev) => ({ ...prev, [key]: value }));
  };

  const handleReset = (key: string) => {
    setValues((prev) => ({ ...prev, [key]: defaults[key] }));
  };

  const toggleDisabled = async (titleKey: string) => {
    if (!canEdit) return;
    const disabledKey = titleKey.replace(/_title$/, "_disabled");
    const currentlyDisabled = !!disabledMap[disabledKey];
    const newValue = !currentlyDisabled;
    setDisabledMap((prev) => ({ ...prev, [disabledKey]: newValue }));
    try {
      await api.patch(`/v1/app-config/${disabledKey}`, { value: newValue ? "true" : "false" });
      setSavedDisabledMap((prev) => ({ ...prev, [disabledKey]: newValue }));
      toast.success(newValue ? "Notification disabled" : "Notification enabled");
    } catch {
      setDisabledMap((prev) => ({ ...prev, [disabledKey]: currentlyDisabled }));
      toast.error("Failed to update");
    }
  };

  const handleSave = async () => {
    if (!canEdit || dirtyCount === 0) return;
    setIsSaving(true);
    const loadingToast = toast.loading(`Saving ${dirtyCount} template(s)...`);
    try {
      const updates = [
        ...Array.from(dirtyKeys).map((key) => ({ key, value: values[key] ?? "" })),
        ...Array.from(dirtyDisabledKeys).map((key) => ({ key, value: disabledMap[key] ? "true" : "false" })),
      ];
      await api.patch("/v1/app-config", { updates });
      setSaved({ ...values });
      setSavedDisabledMap({ ...disabledMap });
      toast.success(`${dirtyCount} template(s) saved`, { id: loadingToast });
    } catch {
      toast.error("Failed to save templates", { id: loadingToast });
    } finally {
      setIsSaving(false);
    }
  };

  if (!canView) {
    return (
      <div className="p-12 text-center bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-2xl m-4 md:m-8">
        <div className="mx-auto w-12 h-12 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 flex items-center justify-center mb-4">
          <ShieldAlert className="h-6 w-6 text-amber-600 dark:text-amber-400" />
        </div>
        <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-100">Permission Denied</h2>
        <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1 max-w-md mx-auto">
          Your access does not include Notification Templates. Ask an administrator to grant the tile in People &amp; Access.
        </p>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-8 pb-20">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 bg-white p-8 rounded-[32px] border border-zinc-100 shadow-sm">
        <div className="space-y-1">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-zinc-950 text-white rounded-2xl">
              <Bell className="h-6 w-6" />
            </div>
            <h1 className="text-3xl font-black tracking-tight text-zinc-900">
              Notification Templates
            </h1>
          </div>
          <p className="text-zinc-500 text-sm font-medium pl-1">
            Edit push notification text sent to parents and staff.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 self-start">
          <button
            type="button"
            onClick={() => setIsDemoOpen(true)}
            className="flex items-center gap-1.5 px-4 h-11 text-[11px] font-bold text-zinc-700 bg-white border border-zinc-200 rounded-xl hover:bg-zinc-50 transition-colors"
          >
            <Play className="h-3.5 w-3.5" />
            DEMO
          </button>
          {!isLoading && canEdit && (
            <button
              onClick={handleSave}
              disabled={isSaving || dirtyCount === 0}
              className="flex items-center justify-center gap-2 px-6 py-3 bg-zinc-900 text-white rounded-xl font-bold text-xs uppercase tracking-wider hover:bg-zinc-800 transition-all active:scale-[0.98] disabled:opacity-40"
            >
              {isSaving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Save className="h-4 w-4" />
              )}
              {dirtyCount > 0
                ? `Save ${dirtyCount} Change${dirtyCount > 1 ? "s" : ""}`
                : "All Saved"}
            </button>
          )}
        </div>
      </div>

      {isLoading ? (
        <div className="py-32 flex flex-col items-center justify-center gap-4 bg-white rounded-[32px] border border-zinc-100 shadow-sm">
          <Loader2 className="h-10 w-10 text-zinc-900 animate-spin" />
          <p className="text-zinc-500 text-sm font-black uppercase tracking-wider animate-pulse">
            Loading templates...
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {TEMPLATE_GROUPS.map((group) => {
            const isExpanded = expandedGroups.has(group.id);
            const GroupIcon = group.icon;
            const groupDirtyCount = group.templates.filter((t) =>
              dirtyKeys.has(t.key),
            ).length;

            // Pair title+body templates for side-by-side display
            const pairs: { label: string; audience: string; titleDef: TemplateDef; bodyDef: TemplateDef }[] = [];
            const used = new Set<string>();
            for (const t of group.templates) {
              if (used.has(t.key)) continue;
              if (t.field === "title") {
                const bodyKey = t.key.replace(/_title$/, "_body");
                const bodyDef = group.templates.find((b) => b.key === bodyKey);
                if (bodyDef) {
                  pairs.push({
                    label: t.label,
                    audience: t.audience,
                    titleDef: t,
                    bodyDef,
                  });
                  used.add(t.key);
                  used.add(bodyDef.key);
                }
              }
            }

            return (
              <div
                key={group.id}
                className="bg-white rounded-[32px] border border-zinc-100 shadow-sm overflow-hidden"
              >
                {/* Group header */}
                <button
                  onClick={() => toggleGroup(group.id)}
                  className="w-full flex items-center justify-between px-8 py-5 hover:bg-zinc-50/50 transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <div className="p-2 bg-zinc-100 rounded-xl text-zinc-600">
                      <GroupIcon className="h-5 w-5" />
                    </div>
                    <div className="text-left">
                      <h2 className="font-black text-zinc-800 text-base">
                        {group.label}
                      </h2>
                      <p className="text-xs text-zinc-400 font-medium">
                        {group.templates.length / 2} notification type
                        {group.templates.length / 2 > 1 ? "s" : ""}
                        {groupDirtyCount > 0 && (
                          <span className="ml-2 text-amber-600 font-bold">
                            {groupDirtyCount} unsaved
                          </span>
                        )}
                      </p>
                    </div>
                  </div>
                  {isExpanded ? (
                    <ChevronDown className="h-5 w-5 text-zinc-400" />
                  ) : (
                    <ChevronRight className="h-5 w-5 text-zinc-400" />
                  )}
                </button>

                <AnimatePresence initial={false}>
                  {isExpanded && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: "auto", opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.2, ease: "easeInOut" }}
                      className="overflow-hidden"
                    >
                      <div className="px-8 pb-6 space-y-5">
                        {pairs.map(({ label, audience, titleDef, bodyDef }) => {
                          const titleDirty = dirtyKeys.has(titleDef.key);
                          const bodyDirty = dirtyKeys.has(bodyDef.key);
                          const isDirty = titleDirty || bodyDirty;
                          const disabledKey = titleDef.key.replace(/_title$/, "_disabled");
                          const isDisabled = !!disabledMap[disabledKey];
                          const allVars = [
                            ...new Set([
                              ...titleDef.variables,
                              ...bodyDef.variables,
                            ]),
                          ];
                          const unknownTitleVars = findUnknownVars(
                            values[titleDef.key] ?? "",
                            titleDef.variables,
                          );
                          const unknownBodyVars = findUnknownVars(
                            values[bodyDef.key] ?? "",
                            bodyDef.variables,
                          );

                          return (
                            <div
                              key={titleDef.key}
                              className={`p-5 rounded-2xl border transition-colors ${
                                isDisabled
                                  ? "border-red-200 bg-red-50/30 opacity-60"
                                  : isDirty
                                    ? "border-amber-200 bg-amber-50/30"
                                    : "border-zinc-100 bg-zinc-50/40"
                              }`}
                            >
                              {/* Row header */}
                              <div className="flex items-center justify-between mb-4">
                                <div className="flex items-center gap-2">
                                  <span className={`font-bold text-sm ${isDisabled ? "text-zinc-400 line-through" : "text-zinc-800"}`}>
                                    {label}
                                  </span>
                                  <span
                                    className={`text-[10px] font-black uppercase tracking-widest px-2 py-0.5 rounded-full ${
                                      audience === "Staff"
                                        ? "bg-violet-100 text-violet-700"
                                        : "bg-blue-100 text-blue-700"
                                    }`}
                                  >
                                    {audience}
                                  </span>
                                  {isDirty && (
                                    <span className="h-2 w-2 rounded-full bg-amber-500" />
                                  )}
                                </div>
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    disabled={!canEdit || isSaving}
                                    onClick={() => toggleDisabled(titleDef.key)}
                                    className={`flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-lg transition-colors ${
                                      !canEdit ? "opacity-60 cursor-not-allowed " : ""
                                    }${
                                      isDisabled
                                        ? "bg-red-100 text-red-600 hover:bg-red-200"
                                        : "bg-emerald-100 text-emerald-700 hover:bg-emerald-200"
                                    }`}
                                  >
                                    <Power className="h-3 w-3" />
                                    {isDisabled ? "Disabled" : "Enabled"}
                                  </button>
                                  {canEdit && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        handleReset(titleDef.key);
                                        handleReset(bodyDef.key);
                                      }}
                                      className="flex items-center gap-1 text-[11px] font-bold text-zinc-400 hover:text-zinc-600 transition-colors"
                                    >
                                      <RotateCcw className="h-3 w-3" />
                                      Reset
                                    </button>
                                  )}
                                </div>
                              </div>

                              {/* Title input */}
                              <div className="space-y-1.5 mb-3">
                                <label className="text-[10px] font-black text-zinc-400 uppercase tracking-widest">
                                  Title
                                </label>
                                <input
                                  type="text"
                                  disabled={!canEdit || isSaving}
                                  value={values[titleDef.key] ?? ""}
                                  onChange={(e) =>
                                    handleChange(titleDef.key, e.target.value)
                                  }
                                  className={`w-full h-10 px-4 border rounded-xl outline-none text-zinc-800 text-sm font-bold transition-colors ${
                                    !canEdit
                                      ? "bg-zinc-100/70 text-zinc-500 cursor-not-allowed border-zinc-200"
                                      : titleDirty
                                        ? "bg-white border-amber-300 focus:border-amber-400"
                                        : "bg-white border-zinc-200 focus:border-zinc-300"
                                  }`}
                                />
                                {unknownTitleVars.length > 0 && (
                                  <p className="text-[10px] text-amber-600 font-medium">
                                    Unknown variable
                                    {unknownTitleVars.length > 1 ? "s" : ""}:{" "}
                                    {unknownTitleVars
                                      .map((v) => `{${v}}`)
                                      .join(", ")}
                                  </p>
                                )}
                              </div>

                              {/* Body textarea */}
                              <div className="space-y-1.5 mb-3">
                                <label className="text-[10px] font-black text-zinc-400 uppercase tracking-widest">
                                  Body
                                </label>
                                <textarea
                                  rows={2}
                                  disabled={!canEdit || isSaving}
                                  value={values[bodyDef.key] ?? ""}
                                  onChange={(e) =>
                                    handleChange(bodyDef.key, e.target.value)
                                  }
                                  className={`w-full p-3 border rounded-xl outline-none text-zinc-800 text-sm font-medium resize-none transition-colors ${
                                    !canEdit
                                      ? "bg-zinc-100/70 text-zinc-500 cursor-not-allowed border-zinc-200"
                                      : bodyDirty
                                        ? "bg-white border-amber-300 focus:border-amber-400"
                                        : "bg-white border-zinc-200 focus:border-zinc-300"
                                  }`}
                                />
                                {unknownBodyVars.length > 0 && (
                                  <p className="text-[10px] text-amber-600 font-medium">
                                    Unknown variable
                                    {unknownBodyVars.length > 1 ? "s" : ""}:{" "}
                                    {unknownBodyVars
                                      .map((v) => `{${v}}`)
                                      .join(", ")}
                                  </p>
                                )}
                              </div>

                              <div aria-live="polite" className="mb-3 rounded-xl border border-line bg-sunken p-4">
                                <p className="mb-2 text-[12px] font-medium text-ink-3">
                                  {audience === "Staff" ? "What staff will see" : "What the family will see"} (example)
                                </p>
                                <p className="break-words text-[14px] font-semibold text-ink">{fillNotice(values[titleDef.key] ?? "", noticeExamples(titleDef.key))}</p>
                                <p className="mt-1 whitespace-pre-line break-words text-[14px] text-ink-2">{fillNotice(values[bodyDef.key] ?? "", noticeExamples(titleDef.key))}</p>
                              </div>

                              {/* Variable chips */}
                              {allVars.length > 0 && (
                                <div className="flex flex-wrap gap-1.5">
                                  <span className="text-[10px] font-bold text-zinc-400 self-center mr-1">
                                    Variables:
                                  </span>
                                  {allVars.map((v) => (
                                    <span
                                      key={v}
                                      className="text-[11px] font-mono font-bold text-zinc-500 bg-zinc-100 px-2 py-0.5 rounded-md"
                                    >
                                      {`{${v}}`}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}
        </div>
      )}

      <VideoDemoModal
        isOpen={isDemoOpen}
        onClose={() => setIsDemoOpen(false)}
        videoUrl={notificationTemplatesDemoVideoUrl}
        title="Notification Templates Demo"
      />
    </div>
  );
}
