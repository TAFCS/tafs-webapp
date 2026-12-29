import { drafts, preview } from "../preview";

export const dynamicParams = false;

export function generateStaticParams() {
    return drafts.map(draft => ({ draft }));
}

export async function GET(_request: Request, { params }: { params: Promise<{ draft: string }> }) {
    return preview((await params).draft);
}
