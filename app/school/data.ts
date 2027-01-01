// Content for the public school website home page (TAFSD-894).
// Photos are stock placeholders. Values in [brackets] are placeholders until
// the school sends the real ones. Notices and stories are sample copy.

export type Photo = { src: string; alt: string; pos: string };
export type Action = { label: string; href: string; variant: 'cta' | 'navy' | 'grey' };

const NBSP_A_LEVEL = 'A\u00A0Level';

export const NAV = [
    { label: 'Schools', href: '#schools' },
    { label: 'Admissions', href: '#admissions' },
    { label: 'School life', href: '#life' },
    { label: 'Notices', href: '#notices' },
    { label: 'Campuses', href: '#campuses' },
];

export const HERO_STORIES: {
    id: string;
    chip: string;
    date: string;
    tag: string;
    title: string;
    text: string;
    photo: Photo;
    actions: Action[];
}[] = [
    {
        id: 'admissions',
        chip: 'Admissions',
        date: '18 December 2026',
        tag: 'Admissions · 18 Dec',
        title: 'Admissions for 2027–28 are open',
        text: `From nursery to ${NBSP_A_LEVEL}, on campuses across Karachi. Admission tests begin on Saturday 16 January.`,
        photo: { src: '/school/hero-classroom.jpg', alt: 'Students in white shirts and maroon ties smiling at their desks in a classroom', pos: '50% 38%' },
        actions: [
            { label: 'Apply online', href: '#admissions', variant: 'cta' },
            { label: 'Test dates and fees', href: '#admissions', variant: 'grey' },
        ],
    },
    {
        id: 'winter-break',
        chip: 'School',
        date: '11 December 2026',
        tag: 'School · 11 Dec',
        title: 'Winter break: classes resume on Monday, 4 January',
        text: 'School closes after the last period on Friday. Homework packs go home with each child.',
        photo: { src: '/school/classroom-boys.jpg', alt: 'A boy smiling over a book at his desk, with classmates behind him', pos: '30% 40%' },
        actions: [{ label: 'Read the notice', href: '#notices', variant: 'navy' }],
    },
    {
        id: 'sports-day',
        chip: 'Sports',
        date: '2 December 2026',
        tag: 'Sports · 2 Dec',
        title: 'Annual sports day results',
        text: 'Results and photos from this year’s sports day.',
        photo: { src: '/school/track.jpg', alt: 'Boys racing on the school running track on sports day', pos: '55% 60%' },
        actions: [{ label: 'See the photos', href: '#life', variant: 'navy' }],
    },
];

export const FEATURED_SCHOOL = {
    name: 'The American Foundation School',
    chip: 'Nursery to Junior V',
    classes: 'Nursery, KG and Junior I to V',
    test: 'Admission test on Saturday 16 January',
    note: 'Where most children start',
    photo: { src: '/school/junior-outside.jpg', alt: 'A young boy in a white shirt and tie standing on the grass outside a school building', pos: '50% 42%' },
};

export const OTHER_SCHOOLS: { name: string; chip: string; test: string; photo: Photo }[] = [
    {
        name: 'The American Foundation Secondary School',
        chip: 'Classes VI to X',
        test: 'Admission test on Sat 23 Jan',
        photo: { src: '/school/classroom-boys.jpg', alt: 'A boy smiling over a book at his desk, with classmates behind him', pos: '30% 45%' },
    },
    {
        name: 'The American Foundation Cambridge School',
        chip: `Senior I to III, O\u00A0Level`,
        test: 'Admission tests on 23 and 30 Jan',
        photo: { src: '/school/girls-classroom.jpg', alt: 'Girls in school uniform seated in rows in a classroom', pos: '30% 55%' },
    },
    {
        name: `The American Foundation School for ${NBSP_A_LEVEL}`,
        chip: 'AS and A2',
        test: 'Admission test on Sat 30 Jan',
        photo: { src: '/school/microscope.jpg', alt: 'A student looking through a microscope in a science lab', pos: '40% 45%' },
    },
];

export const TEST_DAYS = [
    { date: '16 Jan', classes: 'Nursery, KG and Junior I to V', schools: 'The American Foundation School' },
    { date: '23 Jan', classes: 'Classes VI to X and Senior I to III', schools: 'Secondary School and Cambridge School' },
    { date: '30 Jan', classes: `O\u00A0Level, AS and A2`, schools: `Cambridge School and School for ${NBSP_A_LEVEL}` },
];

export const LIFE_STORIES = [
    { tag: 'Sports · 2 Dec', title: 'Sports day 2026: results and photos' },
    { tag: 'Sports · 28 Nov', title: 'House teams for sports day' },
    { tag: 'Events · 14 Aug', title: 'Independence Day assembly' },
];

export const LIFE_PHOTOS: (Photo & { label: string })[] = [
    { src: '/school/track.jpg', alt: 'Boys racing on the school running track', pos: '50% 60%', label: 'Athletics' },
    { src: '/school/sports-kit.jpg', alt: 'A smiling child in red sports kit and a black cap, with classmates around him', pos: '50% 20%', label: 'House teams' },
];

export const SAMPLE_NOTICES = [
    {
        date: '20 Dec',
        title: 'Parent-teacher meeting on Saturday 9 January',
        text: 'Meet your child’s class teacher between 9 am and 12 noon. No appointment needed.',
    },
    {
        date: '18 Dec',
        title: 'Admission test dates for 2027–28',
        text: 'Tests run on 16, 23 and 30 January at every campus.',
    },
];

export const VISIT_PHOTO: Photo = {
    src: '/school/girl-flag.jpg',
    alt: 'A young boy smiling beside a Pakistan flag in his classroom',
    pos: '72% 45%',
};

export const CAMPUSES = [
    { name: 'Gulistan-e-Jauhar', address: 'C-61 to C-65, Block 13, Gulistan-e-Jauhar, Karachi', phone: '[Phone]' },
    { name: 'Gulshan-e-Kaneez Fatima', address: 'B-2, Gulshan-e-Kaneez Fatima, Karachi', phone: '[Phone]' },
    { name: 'North Nazimabad', address: '[Street address], North Nazimabad, Karachi', phone: '[Phone]' },
];

export const FOOTER_COLUMNS = [
    { head: 'Schools', links: ['Foundation School', 'Secondary School', 'Cambridge School', 'School for A Level'] },
    { head: 'Admissions', links: ['How to apply', 'Admission tests', 'Fees', 'Book a visit'] },
    { head: 'Parents', links: ['Parent portal', 'Academic calendar', 'Notices'] },
    { head: 'Contact', links: ['[Email]', '[Phone]', 'Careers'] },
];

export const CAMPUS_LINE = CAMPUSES.map((c) => c.name).join(' · ');
