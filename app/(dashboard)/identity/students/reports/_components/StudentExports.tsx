"use client";

import { useState, type ReactNode } from "react";
import { Button, Modal } from "@/components/ui";
import { useStudentAccess } from "@/hooks/use-student-access";
import { PaperPicker, loadSavedPaper, type PdfPaper } from "@/app/(dashboard)/financial-reports/_components/pdf-paper";

export function StudentExports({
    busy,
    ready,
    onExport,
    children,
    note,
}: {
    busy: "xlsx" | "pdf" | null;
    ready: boolean;
    onExport: (format: "xlsx" | "pdf", paper: PdfPaper) => Promise<boolean>;
    children?: ReactNode;
    note?: string;
}) {
    const access = useStudentAccess();
    const [paper, setPaper] = useState<PdfPaper>(loadSavedPaper);
    const [open, setOpen] = useState(false);
    if (!access.can("export")) return null;
    const disabled = !ready || !!busy;
    const reason = busy ? "Preparing a download" : !ready ? "Wait for the report to load" : undefined;
    return (
        <>
            {children}
            <Button disabled={disabled} title={reason} onClick={() => onExport("xlsx", paper)}>
                {busy === "xlsx" ? "Preparing…" : "Download Excel"}
            </Button>
            <Button disabled={disabled} title={reason} onClick={() => setOpen(true)}>
                Download PDF
            </Button>
            {open && (
                <Modal
                    title="Download PDF"
                    onClose={() => setOpen(false)}
                    footer={
                        <Button
                            variant="primary"
                            disabled={disabled}
                            title={reason}
                            onClick={async () => {
                                if (await onExport("pdf", paper)) setOpen(false);
                            }}
                        >
                            {busy === "pdf" ? "Preparing…" : "Download " + paper + " PDF"}
                        </Button>
                    }
                >
                    <PaperPicker paper={paper} onChange={setPaper} note={note ?? "Sheets too wide for A4 print on A3."} />
                </Modal>
            )}
        </>
    );
}
