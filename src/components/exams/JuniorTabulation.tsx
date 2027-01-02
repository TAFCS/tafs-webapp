"use client";

import { CheckerTabulation } from "./CheckerTabulation";
import { juniorTabulationFilename } from "@/lib/junior-tabulation";

type Props = { id: number; level: string; name: string; year: string; disabled?: boolean };

export function JuniorTabulation({ id, level, name, year, disabled }: Props) {
    const filename = juniorTabulationFilename(level, name, year);
    if (!filename) return null;
    return <CheckerTabulation id={id} role="admin" disabled={disabled} adminFilename={filename} />;
}
