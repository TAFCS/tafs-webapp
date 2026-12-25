import api from "@/lib/api";
import type { NoticeText } from "@/lib/app-notice";

export type LastNotified = { sent_at: string; sent_by_name: string | null; count: number };

export type DefaulterNotice = {
  cc: number;
  student_name: string | null;
  as_of_date: string;
  /** The wording with its {variables}, and this student's values for them. */
  template: NoticeText;
  vars: Record<string, string>;
  can_edit: boolean;
  disabled: boolean;
  previous: { sent_at: string; sent_by_name: string | null; arrears_outstanding: number }[];
};

export async function loadDefaulterNotice(cc: number, asOfDate: string): Promise<DefaulterNotice> {
  const { data } = await api.get(`/v1/financial-reports/defaulters/${cc}/notice-preview`, { params: { as_of_date: asOfDate } });
  return data.data;
}

export async function sendDefaulterNotice(
  cc: number,
  asOfDate: string,
  changed: { notice_title?: string; notice_body?: string },
): Promise<{ sent_at: string; sent_by_name: string | null }> {
  const { data } = await api.post(`/v1/financial-reports/defaulters/${cc}/notify`, { as_of_date: asOfDate, ...changed });
  return data.data;
}

export function errorMessage(err: unknown, fallback: string): string {
  const message = (err as { response?: { data?: { message?: string | string[] } } }).response?.data?.message;
  return Array.isArray(message) ? message.join(" ") : message || fallback;
}
