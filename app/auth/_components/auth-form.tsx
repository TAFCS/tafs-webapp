import type { FormEventHandler, ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { Button, inputBox, PageHeader } from "@/components/ui";

// Keep touch targets comfortable and avoid mobile browsers zooming on focus.
export const authInput = `${inputBox} block h-11 w-full px-3 max-sm:text-base`;

type AuthFormProps = {
    title: string;
    subtitle: ReactNode;
    onSubmit: FormEventHandler<HTMLFormElement>;
    loading: boolean;
    error: string | null;
    action: string;
    busyAction: string;
    children: ReactNode;
};

export function AuthForm({ title, subtitle, onSubmit, loading, error, action, busyAction, children }: AuthFormProps) {
    return (
        <>
            <PageHeader title={title} subtitle={subtitle} />
            <form onSubmit={onSubmit} className="mt-7 space-y-5">
                {children}
                {error && (
                    <div role="alert" className="rounded-lg bg-bad-tint px-3 py-2.5 text-sm wrap-anywhere text-bad">
                        {error}
                    </div>
                )}
                <Button type="submit" variant="cta" disabled={loading} className="min-h-11 w-full">
                    {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
                    {loading ? busyAction : action}
                </Button>
            </form>
        </>
    );
}

export function AuthLoading() {
    return <div role="status" className="flex h-72 items-center justify-center text-sm text-ink-2">Loading…</div>;
}
