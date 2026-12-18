import type { Metadata } from "next";
import { PROFILE } from "./_data/cases";

export const metadata: Metadata = {
    title: { template: `%s — ${PROFILE.name}`, absolute: `${PROFILE.name} — TAFSync work` },
    description: `Pages ${PROFILE.name} designed and built for TAFSync, rebuilt as a mini ERP that runs on made-up data.`,
    robots: { index: true, follow: true },
};

// Public: no session needed (middleware.ts + src/lib/public-paths.ts).
// Nothing under /portfolio calls the API. Every number and name is a local fixture.
export default function PortfolioRoot({ children }: { children: React.ReactNode }) {
    return <div className="bg-canvas font-apple text-ink antialiased">{children}</div>;
}
