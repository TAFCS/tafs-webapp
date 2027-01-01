'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import s from '../school.module.css';
import { NAV } from '../data';
import { CloseIcon, MenuIcon } from './icons';

export function SiteHeader() {
    const [open, setOpen] = useState(false);

    useEffect(() => {
        if (!open) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setOpen(false);
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [open]);

    return (
        <>
            <header className={`${s.wrap} ${s.header}`}>
                <Link href="/school" className={s.brand} aria-label="The American Foundation School, home">
                    <Image src="/logo.png" alt="" width={42} height={40} className={s.brandLogo} preload />
                    <span className={s.brandName}>The American Foundation School</span>
                </Link>
                <nav className={s.nav} aria-label="Main">
                    {NAV.map((item) => (
                        <a key={item.href} href={item.href} className={s.navLink}>
                            {item.label}
                        </a>
                    ))}
                </nav>
                <div className={s.acts}>
                    <a href="#" className={`${s.btn} ${s.btnSm} ${s.outline} ${s.headerPortal}`}>
                        Parent portal
                    </a>
                    <a href="#admissions" className={`${s.btn} ${s.btnSm} ${s.navy}`}>
                        Apply
                    </a>
                    <button
                        type="button"
                        className={`${s.circ} ${s.menuBtn}`}
                        aria-label={open ? 'Close menu' : 'Open menu'}
                        aria-expanded={open}
                        aria-controls="school-menu"
                        onClick={() => setOpen((v) => !v)}
                    >
                        {open ? <CloseIcon /> : <MenuIcon />}
                    </button>
                </div>
            </header>
            <nav id="school-menu" className={`${s.wrap} ${s.mnav}`} aria-label="Menu" hidden={!open}>
                {NAV.map((item) => (
                    <a key={item.href} href={item.href} className={s.mnavLink} onClick={() => setOpen(false)}>
                        {item.label}
                    </a>
                ))}
                <a href="#" className={s.mnavLink} onClick={() => setOpen(false)}>
                    Parent portal
                </a>
            </nav>
        </>
    );
}
