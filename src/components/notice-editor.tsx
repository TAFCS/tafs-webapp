"use client";

import { useId, useRef } from "react";
import Link from "next/link";
import { Button, Field, cx, inputBox, inputCls } from "@/components/ui";
import { NOTICE_BODY_MAX, NOTICE_TITLE_MAX, fillNotice, noticeProblem, type NoticeText } from "@/lib/app-notice";

/**
 * TAFSD-854: change the words of a notice for this send and see it as the
 * family will. Without permission to edit Notification Templates it is the
 * preview alone.
 */
export function NoticeEditor({
  text,
  saved,
  vars,
  canEdit,
  onChange,
  disabled,
}: {
  text: NoticeText;
  /** The wording on Notification Templates, to go back to. */
  saved: NoticeText;
  vars: Record<string, string>;
  canEdit: boolean;
  onChange: (next: NoticeText) => void;
  disabled?: boolean;
}) {
  const id = useId();
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const problem = noticeProblem(text, vars);
  const changed = text.title !== saved.title || text.body !== saved.body;

  const insert = (key: string) => {
    const at = bodyRef.current?.selectionStart ?? text.body.length;
    const end = bodyRef.current?.selectionEnd ?? at;
    onChange({ ...text, body: `${text.body.slice(0, at)}{${key}}${text.body.slice(end)}`.slice(0, NOTICE_BODY_MAX) });
    bodyRef.current?.focus();
  };

  return (
    <div className="space-y-4">
      {canEdit && (
        <>
          <Field label="Title" htmlFor={`${id}-title`}>
            <input
              id={`${id}-title`}
              value={text.title}
              maxLength={NOTICE_TITLE_MAX}
              disabled={disabled}
              onChange={(e) => onChange({ ...text, title: e.target.value })}
              className={inputCls}
            />
          </Field>
          <Field label="Message" htmlFor={`${id}-body`}>
            <textarea
              id={`${id}-body`}
              ref={bodyRef}
              rows={4}
              value={text.body}
              maxLength={NOTICE_BODY_MAX}
              disabled={disabled}
              onChange={(e) => onChange({ ...text, body: e.target.value })}
              className={cx("block w-full resize-y px-3 py-2 leading-5", inputBox)}
            />
          </Field>
          {Object.keys(vars).length > 0 && <div className="space-y-1.5">
            <p className="text-[12px] text-ink-3">Filled in for each student. Click one to add it to the message:</p>
            <div className="flex flex-wrap gap-1.5">
              {Object.keys(vars).map((key) => (
                <Button key={key} size="sm" disabled={disabled} onClick={() => insert(key)}>
                  {key.replace(/_/g, " ")}
                </Button>
              ))}
            </div>
          </div>}
        </>
      )}

      <div aria-live="polite" className="rounded-xl border border-line bg-sunken p-4">
        <p className="mb-2 text-[12px] font-medium text-ink-3">What the family will see{vars.student_name ? ` (${vars.student_name})` : ""}</p>
        <p className="break-words text-[14px] font-semibold text-ink">{fillNotice(text.title, vars)}</p>
        <p className="mt-1 whitespace-pre-line break-words text-[14px] text-ink-2">{fillNotice(text.body, vars)}</p>
      </div>

      {canEdit && problem && <p role="alert" className="text-[13px] text-bad">{problem}</p>}
      {canEdit && (
        <p className="flex flex-wrap items-center gap-x-2 text-[12px] text-ink-3">
          <span>
            Changes here are for this send only. The usual wording is on{" "}
            <Link href="/admin/notification-templates" target="_blank" className="font-medium text-brand hover:underline">Notification Templates</Link>.
          </span>
          {changed && (
            <button type="button" disabled={disabled} onClick={() => onChange(saved)} className="font-medium text-brand hover:underline">
              Undo my changes
            </button>
          )}
        </p>
      )}
    </div>
  );
}
