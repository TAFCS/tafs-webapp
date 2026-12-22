import { useEffect } from "react";

type Guard = () => boolean;
let current: Guard | null = null;

/** Asked by the shell's Back arrow before it leaves the page. */
export const mayGoBack = () => !current || current();

/**
 * For a page with unsaved work: `guard` runs when Back is pressed, and
 * returning false keeps the person on the page. Pass null when all is saved.
 */
export function useBackGuard(guard: Guard | null) {
    useEffect(() => {
        if (!guard) return;
        current = guard;
        return () => {
            if (current === guard) current = null;
        };
    }, [guard]);
}
