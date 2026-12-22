"use client";

import { useSyncExternalStore } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { IconButton } from "@/components/ui";
import { mayGoBack } from "@/hooks/use-back-guard";
import { isPageToReturnTo, pageAbove } from "@/lib/page-back";

/** The part of the browser's Navigation API used here; older browsers lack it. */
type BrowserNavigation = EventTarget & {
    currentEntry: { index: number } | null;
    entries(): { url: string | null }[];
};
const browserNavigation = () => (window as unknown as { navigation?: BrowserNavigation }).navigation;

function subscribe(onChange: () => void) {
    const nav = browserNavigation();
    // Next.js changes the address inside an insertion effect, where React allows no updates: wait for it to end.
    const onEntryChange = () => queueMicrotask(onChange);
    nav?.addEventListener("currententrychange", onEntryChange);
    return () => nav?.removeEventListener("currententrychange", onEntryChange);
}

function hasPageToReturnTo() {
    const nav = browserNavigation();
    // Without the API the browser won't say what the previous entry is, only that there is one.
    if (!nav) return window.history.length > 1;
    const index = nav.currentEntry?.index ?? 0;
    return index > 0 && isPageToReturnTo(nav.entries()[index - 1]?.url, window.location.origin);
}

/**
 * The arrow back to the previous page (TAFSD-823). The shell gives it to every
 * page but the main tabs, beside the page's heading: in PageHeader, or in the
 * slim bar on pages without one. A page never adds its own.
 */
export function BackButton({ moduleOfHref }: { moduleOfHref: Record<string, string> }) {
    const router = useRouter();
    const pathname = usePathname();
    const canReturn = useSyncExternalStore(subscribe, hasPageToReturnTo, () => false);
    return (
        <IconButton
            icon={ArrowLeft}
            label="Back"
            className="bg-fill print:hidden"
            onClick={() => {
                if (!mayGoBack()) return;
                // Going up replaces this entry, so the next Back keeps going up instead of returning here.
                if (canReturn) router.back();
                else router.replace(pageAbove(pathname, moduleOfHref));
            }}
        />
    );
}
