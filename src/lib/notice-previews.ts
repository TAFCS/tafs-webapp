import api from "@/lib/api";
import type { NoticeText } from "@/lib/app-notice";

/**
 * TAFSD-870: a message as one family would get it, before it is sent. `title`
 * and `body` still hold their {variables}; `vars` are that student's values.
 */
export type NoticePreview = NoticeText & {
  vars: Record<string, string>;
  can_edit: boolean;
  /** Switched off on Notification Templates, so nothing goes out. */
  disabled: boolean;
  /** Why this one student's family gets nothing. */
  skip_reason?: string | null;
  /** Shown under the message, e.g. how many families it reaches. */
  note?: string;
};

type VoucherNoticeInput =
  /** An existing voucher: released, sent again (default), regenerated or split. */
  | { voucher_id: number; purpose?: "SEND" | "REISSUE" | "BALANCE"; issue_date?: string; due_date?: string; pay_immediately_custom_dates?: boolean }
  /** A voucher about to be issued. */
  | {
      student_id: number;
      /** The heads on it; without them, every unissued head between the fee dates. */
      student_fee_ids?: number[];
      fee_date_from?: string;
      fee_date_to: string;
      issue_date: string;
      due_date: string;
      pay_immediately_custom_dates?: boolean;
      hold_back_arrears?: boolean;
    };

export async function previewVoucherNotice(input: VoucherNoticeInput): Promise<NoticePreview> {
  const { data } = await api.post("/v1/vouchers/notice-preview", input);
  return data.data;
}
