/**
 * TAFSD-870: made-up values that fill a template's {variables} in its example.
 * Shaped like what the server fills in, so the example reads like the message.
 */
const EXAMPLES: Record<string, string> = {
  student_name: "Ali Khan",
  employee_name: "Sara Ahmed",
  gr_number: "GR-1234",
  class_name: "Class VI A",
  campus_name: "Main Campus",
  month: "September 2026",
  oldest_month: "June 2026",
  due_date: "Tuesday 15 September",
  expiry_date: "Sunday 20 September",
  amount: "Rs. 12,500",
  outstanding_amount: "Rs. 26,000",
  arrears_amount: "Rs. 25,000",
  late_fee_amount: "Rs. 1,000",
  months_behind: "2",
  voucher_number: "100245",
  charges: "Swimming (September)",
  time: "8:05 AM",
  start_time: "8:00 AM",
  end_time: "2:00 PM",
  date: "Monday 14 September",
  dates: "14 to 16 September",
  date_list: "5, 12 and 19 September",
  from_date: "Monday 14 September",
  to_date: "Wednesday 16 September",
  effective_from: "14 September 2026",
  effective_to: "30 September 2026",
  description: "Eid holidays",
  period: "September 2026",
  leave_type: "Casual Leave",
  decision: "approved",
  change: "8:00 AM to 2:00 PM is now 9:00 AM to 3:00 PM",
  changed_by: "the office",
  kind: "notice",
  label: "Sports Day",
  summary: "Sports Day is on Friday.",
  desk: "Accounts",
  topic: "Fees",
  topic_clause: ' about "Fees"',
  comment: "Please attach a clear copy.",
  reason: "Please attach a clear copy.",
  reason_clause: " Reason: Please attach a clear copy.",
  note: "Checked with the class teacher.",
  note_clause: " Note: Checked with the class teacher.",
  attendance_note: "Attendance is required.",
};

/** The extracurricular templates write "Rs" themselves. */
const EC_EXAMPLES = { ...EXAMPLES, amount: "4,500", expiry_date: "20 Sep 2026", voucher_number: "EC100245" };

/** Fee messages name the voucher's months the way the voucher prints them. */
const FEE_EXAMPLES = { ...EXAMPLES, month: "SEPTEMBER 26" };

export const noticeExamples = (templateKey: string): Record<string, string> =>
  templateKey.startsWith("notif_ec_") ? EC_EXAMPLES : /^notif_fee_(issued|due|overdue)/.test(templateKey) ? FEE_EXAMPLES : EXAMPLES;
