'use client';

import { useState, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { authService } from '@/lib/auth.service';
import { Field } from '@/components/ui';
import { AuthForm, authInput, AuthLoading } from '../_components/auth-form';

function ResetPasswordForm() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const email = searchParams.get('email') ?? '';

    const [code, setCode] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError(null);

        if (!email) {
            setError('Missing email. Please start from the forgot password page.');
            return;
        }

        if (code.length !== 4) {
            setError('Please enter the 4-digit verification code.');
            return;
        }

        if (newPassword !== confirmPassword) {
            setError('Passwords do not match.');
            return;
        }

        if (newPassword.length < 8) {
            setError('Password must be at least 8 characters.');
            return;
        }

        setLoading(true);
        try {
            await authService.resetPasswordStaff(email, code, newPassword);
            router.push('/auth/login');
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
        <AuthForm
            title="Reset your password"
            subtitle={email
                ? <>A verification code was sent to <span className="font-medium wrap-anywhere text-ink">{email}</span></>
                : 'Enter the code sent to your email along with your new password.'}
            onSubmit={handleSubmit}
            loading={loading}
            error={error}
            action="Reset password"
            busyAction="Resetting…"
        >
            <Field htmlFor="code" label="Verification code">
                <input
                    id="code"
                    name="code"
                    type="text"
                    inputMode="numeric"
                    maxLength={4}
                    required
                    value={code}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    className={`${authInput} text-center font-semibold tracking-[0.3em] tabular-nums`}
                    placeholder="0000"
                />
            </Field>
            <Field htmlFor="new-password" label="New password">
                <input
                    id="new-password"
                    name="new-password"
                    type="password"
                    autoComplete="new-password"
                    required
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className={authInput}
                    placeholder="Min 8 characters"
                />
            </Field>
            <Field htmlFor="confirm-password" label="Confirm password">
                <input
                    id="confirm-password"
                    name="confirm-password"
                    type="password"
                    autoComplete="new-password"
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className={authInput}
                    placeholder="••••••••"
                />
            </Field>
        </AuthForm>
    );
}

export default function ResetPasswordPage() {
    return (
        <Suspense fallback={<AuthLoading />}>
            <ResetPasswordForm />
        </Suspense>
    );
}
