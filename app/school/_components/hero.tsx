'use client';

import Image from 'next/image';
import { useState } from 'react';
import s from '../school.module.css';
import { HERO_STORIES } from '../data';
import { ArrowLeft, ArrowRight } from './icons';
import { KeepYears } from './nowrap';

const VARIANT = { cta: s.cta, navy: s.navy, grey: s.grey } as const;

export function Hero() {
    const [current, setCurrent] = useState(0);
    const count = HERO_STORIES.length;
    const story = HERO_STORIES[current];
    const show = (i: number) => setCurrent((i + count) % count);

    return (
        <>
            <section className={s.frame} aria-label="Featured">
                <div className={s.hero}>
                    <div className={s.heroMedia}>
                        {HERO_STORIES.map((item, i) => (
                            <Image
                                key={item.id}
                                src={item.photo.src}
                                alt={i === current ? item.photo.alt : ''}
                                aria-hidden={i !== current}
                                fill
                                sizes="100vw"
                                preload={i === 0}
                                className={`${s.heroImg} ${i === current ? s.heroImgOn : ''}`}
                                style={{ objectPosition: item.photo.pos }}
                            />
                        ))}
                    </div>
                    <div className={s.heroCard}>
                        <div className={s.heroMeta}>
                            <span className={`${s.chip} ${s.chipDark}`}>{story.chip}</span>
                            <span className={s.meta}>{story.date}</span>
                        </div>
                        <h1 className={s.h1}>
                            <KeepYears text={story.title} />
                        </h1>
                        <p className={s.heroText}>{story.text}</p>
                        <div className={s.btns}>
                            {story.actions.map((a) => (
                                <a key={a.label} href={a.href} className={`${s.btn} ${VARIANT[a.variant]}`}>
                                    {a.label}
                                </a>
                            ))}
                        </div>
                    </div>
                    <div className={s.slider}>
                        <span className={`${s.chip} ${s.count}`} aria-live="polite">
                            {current + 1} / {count}
                        </span>
                        <button type="button" className={s.circ} aria-label="Previous story" onClick={() => show(current - 1)}>
                            <ArrowLeft />
                        </button>
                        <button type="button" className={s.circ} aria-label="Next story" onClick={() => show(current + 1)}>
                            <ArrowRight />
                        </button>
                    </div>
                </div>
            </section>
            <div className={s.wrap}>
                <div className={s.tabs} role="group" aria-label="Featured stories">
                    {HERO_STORIES.map((item, i) => (
                        <button
                            key={item.id}
                            type="button"
                            className={`${s.tab} ${i === current ? s.tabOn : ''}`}
                            aria-pressed={i === current}
                            onClick={() => show(i)}
                        >
                            <span className={s.meta}>{item.tag}</span>
                            <span className={s.tabTitle}>
                                <KeepYears text={item.title} />
                            </span>
                        </button>
                    ))}
                </div>
            </div>
        </>
    );
}
