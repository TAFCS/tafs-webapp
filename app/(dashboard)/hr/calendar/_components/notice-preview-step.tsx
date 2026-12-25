"use client";

import { useState } from "react";
import { BellRing, Loader2 } from "lucide-react";
import { Button, Modal } from "@/components/ui";
import { NoticeEditor } from "@/components/notice-editor";
import { changedNotice, noticeProblem } from "@/lib/app-notice";
import type { CalendarNoticePreview, ChangedNotice } from "@/lib/hr.service";

/** TAFSD-854: the message families get for this holiday or weekend opening, before it is saved and sent. */
export function NoticePreviewStep({
  preview,
  editing,
  saving,
  error,
  onBack,
  onConfirm,
}: {
  preview: CalendarNoticePreview;
  editing: boolean;
  saving: boolean;
  error: string | null;
  onBack: () => void;
  onConfirm: (notice: ChangedNotice) => void;
}) {
  const saved = { title: preview.title, body: preview.body };
  const [text, setText] = useState(saved);
  const count = editing ? preview.students - preview.already_told : preview.students;
  const back = () => { if (!saving) onBack(); };

  return (
    <Modal
      title="Check the message to families"
      subtitle={
        `Saving sends this to the families of ${count.toLocaleString()} student${count === 1 ? "" : "s"} in the parent app.` +
        (editing && preview.already_told > 0 ? " Families already told about this day are not told again." : "")
      }
      icon={BellRing}
      onClose={back}
      closeOnBackdrop={false}
      footer={
        <>
          <Button onClick={back} disabled={saving}>Back</Button>
          <Button variant="primary" onClick={() => onConfirm(changedNotice(text, saved))} disabled={saving || noticeProblem(text, preview.vars) !== null}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Save and send
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <NoticeEditor text={text} saved={saved} vars={preview.vars} canEdit={preview.can_edit} onChange={setText} disabled={saving} />
        {error && <p role="alert" className="text-[13px] text-bad">{error}</p>}
      </div>
    </Modal>
  );
}
