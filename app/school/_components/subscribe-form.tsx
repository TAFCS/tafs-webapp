'use client';

import { useState, type FormEvent } from 'react';
import s from '../school.module.css';

// No backend for notice emails yet, so this checks the address and says
// plainly that nothing was sent.
export function SubscribeForm() {
    const [message, setMessage] = useState('');

    const onSubmit = (e: FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        const input = e.currentTarget.elements.namedItem('email') as HTMLInputElement;
        setMessage('');
        if (!input.value.trim()) {
            input.focus();
            return;
        }
        if (!input.checkValidity()) {
            input.reportValidity();
            return;
        }
        setMessage('Email sign-up is not connected yet, so nothing was sent.');
    };

    return (
        <form onSubmit={onSubmit} noValidate>
            <label htmlFor="notice-email" className={s.label}>
                Parent’s email address
            </label>
            <div className={s.subscribe}>
                <input
                    id="notice-email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    placeholder="name@example.com"
                    className={s.input}
                />
                <button type="submit" className={`${s.btn} ${s.btnSm} ${s.cta}`}>
                    Subscribe
                </button>
            </div>
            <p className={s.subMsg} role="status">
                {message}
            </p>
        </form>
    );
}
