/**
 * TAFSD-854: a notice to families before it goes out. `title` and `body` are
 * the wording with its {variables}; `vars` are one student's values for them.
 * The server fills the variables again for every student when it sends.
 */
export type NoticeText = { title: string; body: string };

export const NOTICE_TITLE_MAX = 120;
export const NOTICE_BODY_MAX = 1000;

export const fillNotice = (text: string, vars: Record<string, string>) =>
  text.replace(/\{(\w+)\}/g, (whole, key: string) => vars[key] ?? whole);

/** Why this wording can't be sent, or null. The server checks the same things. */
export function noticeProblem({ title, body }: NoticeText, vars: Record<string, string>): string | null {
  if (!title.trim()) return "Write a title.";
  if (!body.trim()) return "Write a message.";
  const unknown = [...`${title} ${body}`.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).find((v) => !(v in vars));
  if (unknown) return `{${unknown}} can't be filled in here. Pick from the words listed under the message.`;
  return null;
}

/** What to send with the request: nothing when the saved wording was left alone. */
export function changedNotice(text: NoticeText, saved: NoticeText): { notice_title?: string; notice_body?: string } {
  return text.title === saved.title && text.body === saved.body ? {} : { notice_title: text.title.trim(), notice_body: text.body.trim() };
}
