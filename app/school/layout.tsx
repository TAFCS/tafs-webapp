import type { Metadata } from 'next';
import { Schibsted_Grotesk } from 'next/font/google';
import s from './school.module.css';

const font = Schibsted_Grotesk({ subsets: ['latin'], variable: '--font-school', display: 'swap' });

export const metadata: Metadata = {
    title: { absolute: 'The American Foundation School, Karachi' },
    description: 'Nursery to A Level in Karachi. Admissions for 2027–28 are open.',
    // Not live yet: keep search engines out until the school signs off the content.
    robots: { index: false, follow: false },
};

// Public school website (TAFSD-894): no session needed, see middleware.ts and
// src/lib/public-paths.ts. Nothing here calls the API.
export default function SchoolLayout({ children }: { children: React.ReactNode }) {
    return <div className={`${font.variable} ${s.site}`}>{children}</div>;
}
