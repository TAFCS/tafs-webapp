/**
 * TAFSD-791: open a PDF built in the browser in a new tab, under a real filename.
 *
 * `window.open(URL.createObjectURL(blob))` shows the PDF, but a blob: URL has no
 * name, so saving it from the browser's PDF viewer gives "unknown.pdf" (or a
 * random id). Instead the PDF is posted to /api/pdf-view/<filename>, which sends
 * the same bytes straight back inline; the tab's URL then ends in the filename
 * and Save uses it.
 *
 * Usage, so the popup isn't blocked: call `reservePdfTab()` in the click handler
 * before any await, build the PDF, then `openPdfInTab(blob, filename, tab)`.
 */

/** Open an empty tab now, while the click still counts as a user action. */
export function reservePdfTab(): Window | null {
    const name = `tafs-pdf-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    return window.open("", name);
}

/** Save the PDF under `filename` without opening it. */
export function savePdf(blob: Blob, filename: string) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** A filename made of the given parts, safe on every OS: "Studentwise Fees", "GR 123" → "Studentwise-Fees-GR-123.pdf". */
export function pdfFilename(...parts: Array<string | number | null | undefined>): string {
    const base = parts
        .map((p) => String(p ?? "").trim())
        .filter(Boolean)
        .join("-")
        .replace(/[\\/:*?"<>|]+/g, "-")
        .replace(/\s+/g, "-")
        .replace(/-{2,}/g, "-")
        .replace(/^-|-$/g, "");
    return `${base || "document"}.pdf`;
}

/**
 * Show `blob` in `tab` (from `reservePdfTab`) under `filename`. With no tab
 * (popup blocked) the PDF is saved instead, under the same name.
 */
export function openPdfInTab(blob: Blob, filename: string, tab: Window | null) {
    if (!tab || tab.closed) {
        savePdf(blob, filename);
        return;
    }
    try {
        const dt = new DataTransfer();
        dt.items.add(new File([blob], filename, { type: "application/pdf" }));

        const input = document.createElement("input");
        input.type = "file";
        input.name = "file";
        input.files = dt.files;

        const form = document.createElement("form");
        form.method = "POST";
        form.enctype = "multipart/form-data";
        form.action = `/api/pdf-view/${encodeURIComponent(filename)}`;
        form.target = tab.name;
        form.style.display = "none";
        form.appendChild(input);
        document.body.appendChild(form);
        form.submit();
        form.remove();
    } catch {
        // Old browser without DataTransfer: fall back to the unnamed blob tab.
        const url = URL.createObjectURL(blob);
        tab.location.href = url;
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
    }
}
