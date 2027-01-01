"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import toast from "react-hot-toast";
import { Button } from "@/components/ui";
import { examRunsService } from "@/lib/exam-runs.service";
import { blobErrorMessage, saveBlob } from "@/lib/guide.service";
import { juniorTabulationFilename } from "@/lib/junior-tabulation";

type Props = { id: number; level: string; name: string; year: string; disabled?: boolean };

export function JuniorTabulation({ id, level, name, year, disabled }: Props) {
    const [busy, setBusy] = useState(false);
    const filename = juniorTabulationFilename(level, name, year);
    if (!filename) return null;
    const download = async () => {
        if (busy || disabled) return;
        setBusy(true);
        try {
            const pdf = await examRunsService.juniorTabulation(id);
            if (pdf.type !== "application/pdf" || !pdf.size) throw new Error("Invalid PDF response");
            saveBlob(pdf, filename);
        } catch (err) {
            toast.error(await blobErrorMessage(err, "Could not download the class tabulation. Please try again."));
        } finally {
            setBusy(false);
        }
    };
    return (
        <Button type="button" size="sm" onClick={download} disabled={busy || disabled}
            aria-label={`Download class PDF for ${level} ${name}, ${year}`}
            title="View-only tabulation for all campuses and sections, including saved drafts">
            <Download className="h-4 w-4" aria-hidden />
            {busy ? "Preparing PDF…" : "Class tabulation PDF"}
        </Button>
    );
}
