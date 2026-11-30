import api from "@/lib/api";

/**
 * TAFSD-623: the school name on documents drawn in the browser (admission order,
 * student profile) prints in the school's own font, Template Caps SSi, like the
 * backend's documents. The font is licensed, so it is not in public/: signed-in
 * staff fetch it from GET /v1/documents/school-font once per page load and it is
 * registered with react-pdf. If that fails the heading keeps its old font.
 *
 * Call `await loadSchoolFont()` before `pdf(...)`, then style the school name
 * with `schoolNameFont(fallback)` at render time (not in a module-level
 * StyleSheet, which is built before the font has loaded).
 */
export const SCHOOL_FONT_FAMILY = "Template Caps SSi";

let ready = false;
let loading: Promise<boolean> | null = null;

export function loadSchoolFont(): Promise<boolean> {
    if (ready) return Promise.resolve(true);
    loading ??= (async () => {
        try {
            const { data } = await api.get("/v1/documents/school-font");
            const base64: string | undefined = data?.data?.base64;
            if (!base64) return false;
            const { Font } = await import("@react-pdf/renderer");
            Font.register({ family: SCHOOL_FONT_FAMILY, src: `data:font/ttf;base64,${base64}` });
            ready = true;
            return true;
        } catch (err) {
            console.warn("School font unavailable; the heading keeps its old font.", err);
            return false;
        } finally {
            loading = null;
        }
    })();
    return loading;
}

/** The school name's font: the school font once loaded, else `fallback`. One weight, so normal. */
export function schoolNameFont(fallback: string): { fontFamily: string; fontWeight?: "normal" } {
    return ready ? { fontFamily: SCHOOL_FONT_FAMILY, fontWeight: "normal" } : { fontFamily: fallback };
}
