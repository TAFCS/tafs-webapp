// Routes that stay public even when there's no session: nothing that runs on
// them may bounce a signed-out visitor to /auth/login. Google Play reviews the
// privacy policy signed out (TAFSD-501).
// /portfolio is a public showcase on made-up data.
export const PUBLIC_PATHS = ['/auth', '/privacy-policy', '/portfolio'];

// /school is the public school website (TAFSD-894). Matched by whole segment,
// so a future /schools-report is not public by accident.
const PUBLIC_SECTIONS = ['/school'];

export function isPublicPath(pathname: string): boolean {
    return (
        PUBLIC_PATHS.some((p) => pathname.startsWith(p)) ||
        PUBLIC_SECTIONS.some((p) => pathname === p || pathname.startsWith(`${p}/`))
    );
}
