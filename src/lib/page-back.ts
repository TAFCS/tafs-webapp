// Where the shell's Back button goes (TAFSD-823).

/** Pages that sign you in or only redirect: never somewhere to go back to. */
const isPassThrough = (path: string) => path === "/" || path === "/auth" || path.startsWith("/auth/");

/** True when the browser's previous entry is a page of this app worth returning to. */
export function isPageToReturnTo(previousUrl: string | null | undefined, origin: string): boolean {
    if (!previousUrl) return false;
    try {
        const url = new URL(previousUrl);
        return url.origin === origin && !isPassThrough(url.pathname);
    } catch {
        return false;
    }
}

/**
 * Where Back leads when there is no previous page (a link opened in a new
 * tab): the nearest page above this one in the menu, else its module's tiles
 * page, else Home. Null on Home, which has nothing above it.
 * `moduleOfHref` is every menu and folder href with its module id.
 */
export function pageAbove(pathname: string, moduleOfHref: Record<string, string>): string | null {
    if (pathname === "/home") return null;
    const above = Object.keys(moduleOfHref)
        .filter((href) => pathname.startsWith(href + "/"))
        .sort((a, b) => b.length - a.length)[0];
    if (above) return above;
    const moduleId = moduleOfHref[pathname];
    return moduleId ? `/dashboard?module=${moduleId}` : "/home";
}
