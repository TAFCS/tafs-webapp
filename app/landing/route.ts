import { drafts, preview } from "./preview";

export const dynamic = "force-static";

export function GET() {
    return preview(drafts[0]);
}
