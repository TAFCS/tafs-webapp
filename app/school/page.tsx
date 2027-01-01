import Image from 'next/image';
import s from './school.module.css';
import {
    CAMPUSES,
    CAMPUS_LINE,
    FEATURED_SCHOOL,
    FOOTER_COLUMNS,
    LIFE_PHOTOS,
    LIFE_STORIES,
    OTHER_SCHOOLS,
    SAMPLE_NOTICES,
    TEST_DAYS,
    VISIT_PHOTO,
} from './data';
import { Hero } from './_components/hero';
import { SiteHeader } from './_components/site-header';
import { SubscribeForm } from './_components/subscribe-form';
import { ArrowRight, ArrowUpRight, Book, Calendar, Pin } from './_components/icons';
import { KeepYears } from './_components/nowrap';

export default function SchoolHomePage() {
    return (
        <>
            <SiteHeader />
            <main>
                <Hero />
                <Schools />
                <Admissions />
                <SchoolLife />
                <Notices />
                <Campuses />
            </main>
            <Footer />
        </>
    );
}

function Schools() {
    const f = FEATURED_SCHOOL;
    return (
        <section id="schools" className={`${s.wrap} ${s.sec}`}>
            <div className={s.secHead}>
                <div>
                    <p className={s.eyebrow}>Our schools</p>
                    <h2 className={s.h2}>One path, nursery to A&nbsp;Level</h2>
                </div>
                <p className={s.lede}>
                    Children move up from one school to the next. Pick a school to see its classes, fees and admission test.
                </p>
            </div>
            <div className={s.pk}>
                <a href="#" className={`${s.card} ${s.lift} ${s.feat}`}>
                    <span className={`${s.ph} ${s.featPh}`}>
                        <Image src={f.photo.src} alt={f.photo.alt} fill sizes="(max-width: 1100px) 100vw, 40vw" className={s.img} style={{ objectPosition: f.photo.pos }} />
                        <span className={`${s.chip} ${s.chipWhite} ${s.chipTop}`}>{f.chip}</span>
                    </span>
                    <span className={s.featBody}>
                        <span className={s.featHead}>
                            <span className={`${s.t} ${s.featName}`}>{f.name}</span>
                            <Image src="/logo.png" alt="" width={42} height={40} className={s.crest} />
                        </span>
                        <span className={s.facts}>
                            <span className={s.fact}><Book />{f.classes}</span>
                            <span className={s.fact}><Calendar />{f.test}</span>
                        </span>
                        <span className={s.featFoot}>
                            <span className={s.small}>{f.note}</span>
                            <span className={`${s.btn} ${s.btnXs} ${s.navy}`}>View school</span>
                        </span>
                    </span>
                </a>
                {OTHER_SCHOOLS.map((school) => (
                    <a key={school.name} href="#" className={`${s.card} ${s.lift}`}>
                        <span className={`${s.ph} ${s.narrowPh}`}>
                            <Image src={school.photo.src} alt={school.photo.alt} fill sizes="(max-width: 640px) 100vw, (max-width: 1100px) 33vw, 20vw" className={s.img} style={{ objectPosition: school.photo.pos }} />
                            <span className={`${s.chip} ${s.chipWhite} ${s.chipTop}`}>{school.chip}</span>
                        </span>
                        <span className={s.narrowBody}>
                            <span className={`${s.t} ${s.narrowName}`}>{school.name}</span>
                            <span className={s.small}>{school.test}</span>
                        </span>
                    </a>
                ))}
            </div>
        </section>
    );
}

function Admissions() {
    return (
        <section id="admissions" className={`${s.wrap} ${s.sec}`}>
            <div className={s.adm}>
                <div className={`${s.ph} ${s.admPh}`}>
                    <Image src="/school/classroom-writing.jpg" alt="A boy smiling as he writes at his desk" fill sizes="(max-width: 1100px) 100vw, 40vw" className={s.img} style={{ objectPosition: '58% 35%' }} />
                </div>
                <div className={s.admBody}>
                    <p className={s.eyebrow}>
                        <KeepYears text="Admissions 2027–28" />
                    </p>
                    <h2 className={s.h2}>Admission tests are on Saturdays in January</h2>
                    <p className={s.admText}>
                        Apply online first, then bring your child in for a short test on the day set for their class. The
                        admissions office sends the result and what to do next.
                    </p>
                    <ul className={s.dates}>
                        {TEST_DAYS.map((d) => (
                            <li key={d.date} className={s.drow}>
                                <span className={s.day}>
                                    <span className={s.dayName}>Saturday</span>
                                    <span className={s.dayDate}>{d.date}</span>
                                </span>
                                <span className={s.who}>
                                    <span className={s.whoClasses}>{d.classes}</span>
                                    <span className={s.small}>{d.schools}</span>
                                </span>
                                <a href="#" className={`${s.link} ${s.reg}`}>
                                    Register
                                </a>
                            </li>
                        ))}
                    </ul>
                    <div className={`${s.btns} ${s.admBtns}`}>
                        <a href="#" className={`${s.btn} ${s.cta}`}>Apply online</a>
                        <a href="#" className={`${s.btn} ${s.grey}`}>See fees</a>
                    </div>
                </div>
            </div>
        </section>
    );
}

function SchoolLife() {
    return (
        <section id="life" className={`${s.wrap} ${s.sec}`}>
            <div className={s.life}>
                <div className={s.lifeTxt}>
                    <h2 className={s.h2}>School life</h2>
                    <p className={s.lifeText}>Sports day, Independence Day, science fairs and class trips, from every campus.</p>
                    <div className={s.stList}>
                        {LIFE_STORIES.map((story) => (
                            <a key={story.title} href="#" className={`${s.st} ${s.lift}`}>
                                <span className={s.stText}>
                                    <span className={s.meta}>{story.tag}</span>
                                    <span className={`${s.t} ${s.stTitle}`}>{story.title}</span>
                                </span>
                                <span className={s.go} aria-hidden="true"><ArrowUpRight size={15} /></span>
                            </a>
                        ))}
                    </div>
                    <a href="#" className={`${s.link} ${s.lifeMore}`}>See the gallery</a>
                </div>
                {LIFE_PHOTOS.map((p) => (
                    <div key={p.src} className={`${s.ph} ${s.lifePh}`}>
                        <Image src={p.src} alt={p.alt} fill sizes="(max-width: 640px) 100vw, (max-width: 1100px) 50vw, 35vw" className={s.img} style={{ objectPosition: p.pos }} />
                        <span className={`${s.chip} ${s.chipWhite} ${s.chipBottom}`}>{p.label}</span>
                    </div>
                ))}
            </div>
        </section>
    );
}

function Notices() {
    return (
        <section id="notices" className={`${s.frame} ${s.sec}`} aria-labelledby="notices-head">
            <div className={s.band}>
                <div>
                    <h2 id="notices-head" className={s.bandHead}>Get school notices in your inbox</h2>
                    <p className={s.bandText}>Holidays, test dates, results and events, sent by the school office.</p>
                    <SubscribeForm />
                    <a href="#" className={s.bandLink}>See all notices</a>
                </div>
                <div className={s.stack} aria-hidden="true">
                    {SAMPLE_NOTICES.map((n, i) => (
                        <div key={n.title} className={`${s.note} ${i === 0 ? s.note1 : s.note2}`}>
                            <div className={s.noteHead}>
                                <Image src="/logo.png" alt="" width={28} height={27} className={s.noteLogo} />
                                <span className={s.noteFrom}>The American Foundation School</span>
                                <span className={s.noteDate}>{n.date}</span>
                            </div>
                            <p className={s.noteTitle}><KeepYears text={n.title} /></p>
                            <p className={s.noteText}>{n.text}</p>
                        </div>
                    ))}
                </div>
            </div>
        </section>
    );
}

function Campuses() {
    return (
        <section id="campuses" className={`${s.wrap} ${s.sec}`}>
            <div className={s.secHead}>
                <h2 className={s.h2}>Visit a campus before you apply</h2>
                <p className={s.lede}>See the classrooms, walk the grounds and meet the admissions office.</p>
            </div>
            <div className={s.camps}>
                <a href="#" className={`${s.ph} ${s.lift} ${s.visit}`}>
                    <Image src={VISIT_PHOTO.src} alt={VISIT_PHOTO.alt} fill sizes="(max-width: 640px) 100vw, (max-width: 1100px) 50vw, 25vw" className={s.img} style={{ objectPosition: VISIT_PHOTO.pos }} />
                    <span className={s.visitCard}>
                        <span className={s.visitText}>
                            <span className={`${s.t} ${s.visitTitle}`}>Book a campus visit</span>
                            <span className={s.visitSub}>Pick a day that suits you</span>
                        </span>
                        <span className={`${s.go} ${s.goSunk}`} aria-hidden="true"><ArrowUpRight /></span>
                    </span>
                </a>
                {CAMPUSES.map((c) => (
                    <div key={c.name} className={s.camp}>
                        <span className={s.pin} aria-hidden="true"><Pin /></span>
                        <h3 className={s.campName}>{c.name}</h3>
                        <p className={s.campText}>{c.address}</p>
                        <p className={s.campText}>{c.phone}</p>
                        <a href="#" className={s.dir}>
                            Get directions <ArrowRight size={14} />
                        </a>
                    </div>
                ))}
            </div>
        </section>
    );
}

function Footer() {
    return (
        <footer className={`${s.frame} ${s.foot}`}>
            <div className={s.footIn}>
                <div className={s.footTop}>
                    <div className={s.footBrand}>
                        <Image src="/logo.png" alt="" width={64} height={62} className={s.footLogo} />
                        <p className={s.motto}>Learn to rise and serve.</p>
                    </div>
                    <a href="#admissions" className={`${s.btn} ${s.cta}`}>
                        <KeepYears text="Apply for 2027–28" />
                    </a>
                </div>
                <div className={s.footCols}>
                    {FOOTER_COLUMNS.map((col) => (
                        <div key={col.head} className={s.footCol}>
                            <p className={s.footHead}>{col.head}</p>
                            {col.links.map((label) => (
                                <a key={label} href="#" className={s.footLink}>
                                    {label}
                                </a>
                            ))}
                        </div>
                    ))}
                </div>
                <div className={s.footBottom}>
                    <p>© 2026 The American Foundation School, Karachi</p>
                    <p>{CAMPUS_LINE}</p>
                </div>
            </div>
        </footer>
    );
}
