'use client';

import Link from 'next/link';
import { useState, Suspense } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useSearchParams } from 'next/navigation';
import { Eye, EyeOff } from 'lucide-react';
import { Field, IconButton } from '@/components/ui';
import { AuthForm, authInput, AuthLoading } from '../_components/auth-form';

function LoginForm() {
    const { login } = useAuth();
    const searchParams = useSearchParams();
    const redirectUrl = searchParams.get('redirect');
    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [capsLock, setCapsLock] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [loading, setLoading] = useState(false);

    const handleLogin = async (e: React.FormEvent) => {
        e.preventDefault();
        setError(null);
        setLoading(true);
        try {
            await login(username, password, redirectUrl);
            // redirect handled inside AuthContext
        } catch (err: unknown) {
            const msg =
                (err as { response?: { data?: { message?: string | string[] } } })
                    ?.response?.data?.message;
            setError(Array.isArray(msg) ? msg[0] : (msg ?? 'Invalid credentials. Please try again.'));
        } finally {
            setLoading(false);
        }
    };

    const trackCapsLock = (e: React.KeyboardEvent<HTMLInputElement>) => setCapsLock(e.getModifierState('CapsLock'));

    return (
        <AuthForm
            title="Sign in to TAFSync"
            subtitle="Use your school account to continue."
            onSubmit={handleLogin}
            loading={loading}
            error={error}
            action="Sign in"
            busyAction="Signing in…"
        >
            <Field htmlFor="username" label="Username or email">
                <input
                    id="username"
                    name="username"
                    type="text"
                    autoComplete="username"
                    autoFocus
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className={authInput}
                    placeholder="Enter your username or email"
                />
            </Field>

            <div>
                <Field htmlFor="password" label="Password">
                    <div className="relative">
                        <input
                            id="password"
                            name="password"
                            type={showPassword ? 'text' : 'password'}
                            autoComplete="current-password"
                            required
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            onKeyUp={trackCapsLock}
                            onKeyDown={trackCapsLock}
                            className={`${authInput} pr-12`}
                            placeholder="Enter your password"
                        />
                        <IconButton
                            icon={showPassword ? EyeOff : Eye}
                            label={showPassword ? 'Hide password' : 'Show password'}
                            onClick={() => setShowPassword((v) => !v)}
                            className="absolute right-1.5 top-1/2 -translate-y-1/2"
                        />
                    </div>
                </Field>
                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[13px] font-medium">
                    <span role="status" className="text-warn">{capsLock ? 'Caps Lock is on' : ''}</span>
                    <Link href="/auth/forgot-password" className="ml-auto rounded text-brand hover:underline focus-visible:outline-2 focus-visible:outline-brand">
                        Forgot password?
                    </Link>
                </div>
            </div>
        </AuthForm>
    );
}

export default function LoginPage() {
    return (
        <Suspense fallback={<AuthLoading />}>
            <LoginForm />
        </Suspense>
    );
}
