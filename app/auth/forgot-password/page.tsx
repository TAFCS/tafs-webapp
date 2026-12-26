'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { authService } from '@/lib/auth.service';
import { Field } from '@/components/ui';
import { AuthForm, authInput } from '../_components/auth-form';

export default function ForgotPasswordPage() {
    const router = useRouter();
    const [email, setEmail] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError(null);
        setLoading(true);
        try {
            await authService.forgotPasswordStaff(email);
            router.push(`/auth/reset-password?email=${encodeURIComponent(email)}`);
        } catch (err: unknown) {
            const msg =
                (err as { response?: { data?: { message?: string | string[] } } })
                    ?.response?.data?.message;
            setError(Array.isArray(msg) ? msg[0] : (msg ?? 'Something went wrong. Please try again.'));
        } finally {
            setLoading(false);
        }
    };

    return (
        <>
            <AuthForm
                title="Forgot your password?"
                subtitle="Enter your email address and we’ll send you a verification code."
                onSubmit={handleSubmit}
                loading={loading}
                error={error}
                action="Send verification code"
                busyAction="Sending…"
            >
                <Field htmlFor="email" label="Email address">
                    <input
                        id="email"
                        name="email"
                        type="email"
                        autoComplete="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className={authInput}
                        placeholder="your.email@tafs.edu"
                    />
                </Field>
            </AuthForm>
            <Link href="/auth/login" className="mt-5 inline-block rounded text-[13px] font-medium text-brand hover:underline focus-visible:outline-2 focus-visible:outline-brand">
                Back to login
            </Link>
        </>
    );
}
