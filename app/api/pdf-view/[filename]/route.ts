import { NextRequest, NextResponse } from 'next/server';

/**
 * TAFSD-791: hands a PDF built in the browser straight back, inline, at a URL
 * that ends in its filename.
 *
 * A PDF opened in a new tab as a blob: URL has no name, so saving it from the
 * browser's PDF viewer gives "unknown.pdf" (or a random id). Posting the bytes
 * here instead puts the viewer on /api/pdf-view/<name>.pdf with a matching
 * Content-Disposition, so Save uses that name. Nothing is stored: the response
 * is the caller's own upload. See `openPdfInTab` in src/lib/open-pdf.ts.
 */

const MAX_BYTES = 4 * 1024 * 1024; // under Vercel's 4.5 MB request-body cap

/** Same-origin only, so another site can't use this to serve a PDF from our domain. */
function sameOrigin(req: NextRequest): boolean {
    const site = req.headers.get('sec-fetch-site');
    if (site) return site === 'same-origin';
    const origin = req.headers.get('origin');
    return !!origin && origin === req.nextUrl.origin;
}

function safeName(raw: string): string {
    const base = raw
        .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 150);
    const name = base || 'document';
    return /\.pdf$/i.test(name) ? name : `${name}.pdf`;
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ filename: string }> }) {
    if (!sameOrigin(req)) return new NextResponse('Forbidden', { status: 403 });
    if (!req.cookies.get('tafs_session')) return new NextResponse('Sign in again to open this PDF.', { status: 401 });

    const length = Number(req.headers.get('content-length') ?? 0);
    if (length > MAX_BYTES + 64 * 1024) return new NextResponse('PDF too large', { status: 413 });

    let file: FormDataEntryValue | null;
    try {
        file = (await req.formData()).get('file');
    } catch {
        return new NextResponse('Bad request', { status: 400 });
    }
    if (!file || typeof file === 'string') return new NextResponse('No PDF sent', { status: 400 });
    if (file.size > MAX_BYTES) return new NextResponse('PDF too large', { status: 413 });

    const bytes = new Uint8Array(await file.arrayBuffer());
    // Only ever echo a real PDF ("%PDF-").
    const isPdf = bytes.length > 5 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 && bytes[4] === 0x2d;
    if (!isPdf) return new NextResponse('Not a PDF', { status: 415 });

    const { filename } = await ctx.params;
    let decoded = filename;
    try {
        decoded = decodeURIComponent(filename);
    } catch {
        // keep the raw segment
    }
    const name = safeName(decoded);
    const ascii = name.replace(/[^\x20-\x7e]/g, '_');

    return new NextResponse(bytes, {
        status: 200,
        headers: {
            'Content-Type': 'application/pdf',
            'Content-Disposition': `inline; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`,
            'Content-Length': String(bytes.length),
            'Cache-Control': 'no-store',
            'X-Content-Type-Options': 'nosniff',
            'Referrer-Policy': 'no-referrer',
        },
    });
}
