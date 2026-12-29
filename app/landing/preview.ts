import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";

export const drafts = ["12", "11", "10", "9", "8", "7", "4"];

// Keep the standalone exports intact. The same photo can be embedded many
// times across drafts. Replace its single file in public/landing-assets to edit it.
const files = new Map(Object.entries({
    "57fc93caaabd": "01-school-portrait.jpg",
    "9b4417be55b4": "02-pakistan-flag.jpg",
    "1a050a011f3f": "03-track-race.jpg",
    "c397c466ee30": "04-red-sports-kit.jpg",
    "bcbac3cb8851": "05-classroom.jpg",
    "921cf563ae12": "06-reading.jpg",
    "b83048a7a621": "07-girls-classroom.jpg",
    "f9064c719b50": "08-science-lab.jpg",
    "62e7f0694828": "09-writing.jpg",
    "6d397d7628eb": "10-school.png",
    "3f9b43062599": "11-secondary.png",
    "f3e9e3aa96d3": "12-cambridge.png",
    "af2c8c031a37": "13-a-level.png"
}));

function imageUrl(_: string, encoded: string) {
    const key = createHash("sha256").update(Buffer.from(encoded, "base64")).digest("hex").slice(0, 12);
    const file = files.get(key);
    if (!file) throw new Error(`Missing landing asset for ${key}`);
    return "/landing-assets/" + file;
}

function picker(current: string) {
    const links = drafts.map(id =>
        `<a href="/landing/${id}" aria-label="Draft ${id}"${current === id ? ' aria-current="page"' : ""}>${id}</a>`
    );
    return `<nav class="draft-picker" aria-label="Landing page drafts">
        <strong>Design preview</strong>
        <span>Sample content</span>
        <div>${links.join("")}</div>
    </nav>`;
}

const styles = `<style>
.draft-picker{display:flex;align-items:center;justify-content:center;gap:12px;padding:8px 12px;background:#0f2a47;color:white;font:14px/1.3 system-ui,sans-serif}
.draft-picker span{color:#cad7e4}
.draft-picker div{display:flex;gap:4px;margin-left:10px}
.draft-picker a{display:grid;place-items:center;color:white;width:36px;height:34px;border-radius:6px;font-weight:600}
.draft-picker a:hover,.draft-picker a:focus-visible{background:#255a94;color:white}
.draft-picker a[aria-current]{background:white;color:#0f2a47}
@media(max-width:580px){.draft-picker{flex-wrap:wrap;gap:6px 12px}.draft-picker div{width:100%;margin:0;justify-content:center}}
@media print{.draft-picker{display:none}}
</style>`;

export async function preview(id: string) {
    if (!drafts.includes(id)) return new Response("Draft not found", { status: 404 });
    const source = await readFile(path.join(process.cwd(), "landing-drafts", `home-draft-${id}.html`), "utf8");
    const html = source
        .replace(/data:image\/(?:png|jpeg);base64,([\w+/=]+)/g, imageUrl)
        .replace("</head>", styles + "</head>")
        .replace("<body>", "<body>" + picker(id));
    return new Response(html, {
        headers: {
            "Content-Type": "text/html; charset=utf-8",
            "X-Robots-Tag": "noindex, nofollow",
            "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self'; base-uri 'none'; form-action 'none'",
        },
    });
}
