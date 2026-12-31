import React from 'react';
import { Document, Page, Text, View, Image, StyleSheet, Font } from '@react-pdf/renderer';
import { schoolNameFont } from '@/lib/school-font';

// Don't break words like "Campus" across lines.
Font.registerHyphenationCallback((word) => [word]);

/**
 * TAFSD-755: A4 print of a student's fee schedule from Studentwise Fees.
 * Same design as the Student Profile print (TAFSD-345): logo, school heading
 * by class, title, campus, photo, then a CC / GR / STATUS / SESSION strip.
 * Five columns only: fee description, month, status, amount, scholarship.
 * The table header repeats on every page; the footer carries the page count.
 *
 * TAFSD-871: page one also carries the three figures the parent app shows:
 * fees for the year, paid this year and due now, read from the server when
 * the print is made.
 */

export interface StudentFeesLine {
    description: string;
    month: string;
    /** PAID, PART PAID, ISSUED, NOT ISSUED, WAIVED. */
    status: string;
    /** After any discount, before scholarship: the Amount column on screen. */
    amount: number;
    scholarshipPct: number;
    /** amount × scholarshipPct / 100, rounded like the on-screen Final figure. */
    scholarshipAmount: number;
}

/** TAFSD-871: the saved account's three figures, labelled as on screen. */
export interface StudentFeesPrintSummary {
    chargedLabel: string;
    paidLabel: string;
    charged: number;
    paid: number;
    due: number;
    /** "AS OF 29 DEC 2026", or "WHOLE ACCOUNT, AS OF …" for another year. */
    dueAsOf: string;
    /** Plain lines printed under the figures. */
    notes: string[];
}

export interface StudentFeesPrintData {
    schoolName: string;
    campusName: string;
    logoUrl: string | null;
    photoDataUrl: string | null;
    name: string;
    cc: number | string;
    gr: string;
    klass: string;
    status: string;
    academicYear: string;
    summary: StudentFeesPrintSummary;
    lines: StudentFeesLine[];
    printedAt: string;
    printedBy: string;
}

const RULE = '#888';

const W = { desc: '36%', month: '16%', status: '16%', amount: '15%', schol: '17%' };

const s = StyleSheet.create({
    page: {
        paddingTop: 24,
        paddingBottom: 40,
        paddingHorizontal: 30,
        fontFamily: 'Helvetica',
        fontSize: 8,
        color: '#000',
    },
    bold: { fontFamily: 'Helvetica-Bold' },
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingBottom: 6,
        borderBottomWidth: 1.25,
        borderColor: '#000',
        marginBottom: 8,
    },
    logo: { width: 44, height: 44, marginRight: 10 },
    titleBox: { flex: 1 },
    school: { fontSize: 10.5, fontFamily: 'Helvetica-Bold', letterSpacing: 0.3 },
    title: { fontSize: 14, fontFamily: 'Helvetica-Bold', marginTop: 2, letterSpacing: 0.5 },
    campus: { fontSize: 8.5, fontFamily: 'Helvetica-Bold', marginTop: 2 },
    photoBox: { width: 62, alignItems: 'center', marginLeft: 8 },
    photoInner: {
        width: 62,
        height: 74,
        borderWidth: 0.75,
        borderColor: '#000',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: '#fafafa',
    },
    photoImg: { width: 60.5, height: 72.5, objectFit: 'cover' },
    photoText: { fontSize: 6, color: '#666', fontFamily: 'Helvetica-Bold', textAlign: 'center' },
    strip: {
        flexDirection: 'row',
        marginBottom: 9,
        paddingBottom: 4,
        borderBottomWidth: 0.5,
        borderColor: RULE,
    },
    stripItem: { flex: 1, flexDirection: 'row', alignItems: 'center' },
    stripLabel: { color: '#444', marginRight: 4, fontSize: 8 },
    stripValue: { fontSize: 8 },
    section: { marginBottom: 9 },
    sectionTitle: {
        fontSize: 9.5,
        fontFamily: 'Helvetica-Bold',
        paddingBottom: 2,
        borderBottomWidth: 0.75,
        borderColor: '#000',
        marginBottom: 3,
        letterSpacing: 0.3,
    },
    grid: { flexDirection: 'row', flexWrap: 'wrap' },
    field: {
        width: '50%',
        flexDirection: 'row',
        paddingVertical: 2.2,
        paddingRight: 8,
        borderBottomWidth: 0.5,
        borderColor: RULE,
    },
    fieldLabel: { width: 82, color: '#444', fontSize: 7.5 },
    fieldValue: { flex: 1, fontSize: 7.5 },
    table: { borderTopWidth: 0.5, borderColor: RULE },
    tr: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: 0.5, borderColor: RULE },
    th: { fontFamily: 'Helvetica-Bold', paddingVertical: 2.5, paddingHorizontal: 3, fontSize: 7.5 },
    td: { paddingVertical: 2.5, paddingHorizontal: 3, fontSize: 7.5 },
    right: { textAlign: 'right' },
    totalRow: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: 0.75, borderColor: '#000' },
    empty: { color: '#555', paddingVertical: 2.5, fontSize: 7.5, fontStyle: 'italic' },
    note: { fontSize: 7, color: '#444', marginTop: 3 },
    sumRow: { flexDirection: 'row' },
    sumBox: {
        flex: 1,
        borderWidth: 0.75,
        borderColor: RULE,
        paddingVertical: 4,
        paddingHorizontal: 6,
        marginRight: 6,
    },
    sumBoxDue: { borderWidth: 1.25, borderColor: '#000', marginRight: 0 },
    sumLabel: { fontSize: 7, color: '#444' },
    sumValue: { fontSize: 11, fontFamily: 'Helvetica-Bold', marginTop: 2 },
    sumSub: { fontSize: 6.5, color: '#444', marginTop: 1 },
    footer: {
        position: 'absolute',
        bottom: 16,
        left: 30,
        right: 30,
        fontSize: 7,
        color: '#444',
        borderTopWidth: 0.5,
        borderColor: RULE,
        paddingTop: 3,
    },
});

const toUpper = (x: unknown): string => {
    if (x == null) return '—';
    const str = String(x).trim();
    return str ? str.toUpperCase() : '—';
};

const money = (n: number) => Math.round(n).toLocaleString('en-US');

const pct = (n: number) => `${Number(n.toFixed(2))}%`;

function Field({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
    return (
        <View style={s.field} wrap={false}>
            <Text style={s.fieldLabel}>{label}</Text>
            <Text style={[s.fieldValue, bold ? s.bold : {}]}>{value}</Text>
        </View>
    );
}

export function StudentFeesPDF({ data }: { data: StudentFeesPrintData }) {
    const totalAmount = data.lines.reduce((t, l) => t + l.amount, 0);
    const totalScholarship = data.lines.reduce((t, l) => t + l.scholarshipAmount, 0);
    const hasScholarship = totalScholarship > 0;

    return (
        <Document title={`STUDENTWISE FEES — ${toUpper(data.name)} (C.C. ${data.cc}) ${toUpper(data.academicYear)}`} author="TAFSync">
            <Page size="A4" style={s.page}>
                {/* ── HEADER ── */}
                <View style={s.header}>
                    {data.logoUrl ? <Image src={data.logoUrl} style={s.logo} /> : <View style={s.logo} />}
                    <View style={s.titleBox}>
                        <Text style={[s.school, schoolNameFont('Helvetica-Bold')]}>{toUpper(data.schoolName)}</Text>
                        <Text style={s.title}>STUDENTWISE FEES</Text>
                        {data.campusName ? <Text style={s.campus}>{toUpper(data.campusName)}</Text> : null}
                    </View>
                    <View style={s.photoBox}>
                        <View style={s.photoInner}>
                            {data.photoDataUrl ? (
                                <Image src={data.photoDataUrl} style={s.photoImg} />
                            ) : (
                                <Text style={s.photoText}>NO PHOTO</Text>
                            )}
                        </View>
                    </View>
                </View>

                {/* ── STRIP ── */}
                <View style={s.strip}>
                    <View style={s.stripItem}>
                        <Text style={s.stripLabel}>C.C.:</Text>
                        <Text style={[s.stripValue, s.bold]}>{toUpper(String(data.cc))}</Text>
                    </View>
                    <View style={s.stripItem}>
                        <Text style={s.stripLabel}>G.R.:</Text>
                        <Text style={[s.stripValue, s.bold]}>{toUpper(data.gr)}</Text>
                    </View>
                    <View style={s.stripItem}>
                        <Text style={s.stripLabel}>STATUS:</Text>
                        <Text style={[s.stripValue, s.bold]}>{toUpper(data.status)}</Text>
                    </View>
                    <View style={s.stripItem}>
                        <Text style={s.stripLabel}>SESSION:</Text>
                        <Text style={s.stripValue}>{toUpper(data.academicYear)}</Text>
                    </View>
                </View>

                {/* ── 1. STUDENT ── */}
                <View style={s.section}>
                    <Text style={s.sectionTitle}>1. STUDENT</Text>
                    <View style={s.grid}>
                        <Field label="FULL NAME" value={toUpper(data.name)} bold />
                        <Field label="G.R. NUMBER" value={toUpper(data.gr)} bold />
                        <Field label="CLASS / SECTION" value={toUpper(data.klass)} bold />
                        <Field label="CAMPUS" value={toUpper(data.campusName)} bold />
                    </View>
                </View>

                {/* ── 2. FEES, PAYMENTS AND AMOUNT DUE (TAFSD-871), once, on page one ── */}
                <View style={s.section} wrap={false}>
                    <Text style={s.sectionTitle}>2. FEES, PAYMENTS AND AMOUNT DUE</Text>
                    <View style={s.sumRow}>
                        <View style={s.sumBox}>
                            <Text style={s.sumLabel}>{toUpper(data.summary.chargedLabel)}</Text>
                            <Text style={s.sumValue}>PKR {money(data.summary.charged)}</Text>
                            <Text style={s.sumSub}>{toUpper(data.academicYear)}</Text>
                        </View>
                        <View style={s.sumBox}>
                            <Text style={s.sumLabel}>{toUpper(data.summary.paidLabel)}</Text>
                            <Text style={s.sumValue}>PKR {money(data.summary.paid)}</Text>
                            <Text style={s.sumSub}>{toUpper(data.academicYear)}</Text>
                        </View>
                        <View style={[s.sumBox, s.sumBoxDue]}>
                            <Text style={s.sumLabel}>DUE NOW</Text>
                            <Text style={s.sumValue}>PKR {money(data.summary.due)}</Text>
                            <Text style={s.sumSub}>{toUpper(data.summary.dueAsOf)}</Text>
                        </View>
                    </View>
                    {data.summary.notes.map((n, i) => (
                        <Text key={i} style={s.note}>{toUpper(n)}</Text>
                    ))}
                </View>

                {/* ── 3. FEE SCHEDULE ── */}
                <View style={s.section}>
                    <Text style={s.sectionTitle}>3. FEE SCHEDULE, {toUpper(data.academicYear)}</Text>
                    <View style={s.table}>
                        {/* `fixed` repeats the column header on every page the table runs onto. */}
                        <View style={s.tr} fixed>
                            <Text style={[s.th, { width: W.desc }]}>FEE DESCRIPTION</Text>
                            <Text style={[s.th, { width: W.month }]}>MONTH</Text>
                            <Text style={[s.th, { width: W.status }]}>STATUS</Text>
                            <Text style={[s.th, s.right, { width: W.amount }]}>AMOUNT</Text>
                            <Text style={[s.th, s.right, { width: W.schol }]}>SCHOLARSHIP</Text>
                        </View>
                        {data.lines.length === 0 ? (
                            <Text style={s.empty}>NO FEES SAVED FOR {toUpper(data.academicYear)}.</Text>
                        ) : (
                            data.lines.map((l, i) => (
                                <View key={i} style={s.tr} wrap={false}>
                                    <Text style={[s.td, { width: W.desc }]}>{toUpper(l.description)}</Text>
                                    <Text style={[s.td, { width: W.month }]}>{toUpper(l.month)}</Text>
                                    <Text style={[s.td, { width: W.status }, l.status === 'PAID' ? s.bold : {}]}>
                                        {toUpper(l.status)}
                                    </Text>
                                    <Text style={[s.td, s.right, { width: W.amount }]}>{money(l.amount)}</Text>
                                    <Text style={[s.td, s.right, { width: W.schol }]}>
                                        {l.scholarshipPct > 0 ? `${money(l.scholarshipAmount)} (${pct(l.scholarshipPct)})` : '—'}
                                    </Text>
                                </View>
                            ))
                        )}
                        {data.lines.length > 0 ? (
                            <>
                                <View style={s.totalRow} wrap={false}>
                                    <Text style={[s.td, s.bold, { width: '68%' }]}>TOTAL</Text>
                                    <Text style={[s.td, s.bold, s.right, { width: W.amount }]}>{money(totalAmount)}</Text>
                                    <Text style={[s.td, s.bold, s.right, { width: W.schol }]}>
                                        {hasScholarship ? money(totalScholarship) : '—'}
                                    </Text>
                                </View>
                                {hasScholarship ? (
                                    <View style={s.totalRow} wrap={false}>
                                        <Text style={[s.td, s.bold, { width: '68%' }]}>NET AFTER SCHOLARSHIP</Text>
                                        <Text style={[s.td, s.bold, s.right, { width: W.amount }]}>
                                            {money(totalAmount - totalScholarship)}
                                        </Text>
                                        <Text style={[s.td, { width: W.schol }]} />
                                    </View>
                                ) : null}
                            </>
                        ) : null}
                    </View>
                    <Text style={s.note}>
                        AMOUNT IS AFTER ANY DISCOUNT AND BEFORE SCHOLARSHIP. SCHOLARSHIP SHOWS THE AMOUNT TAKEN OFF AND ITS PERCENTAGE. AS ON FINANCE, STUDENTWISE FEES.
                    </Text>
                </View>

                {/* ── FOOTER ── */}
                <Text
                    style={s.footer}
                    fixed
                    render={({ pageNumber, totalPages }) =>
                        toUpper(`PRINTED ${data.printedAt} BY ${data.printedBy} FROM TAFSYNC${totalPages > 1 ? ` · PAGE ${pageNumber} OF ${totalPages}` : ''}`)}
                />
            </Page>
        </Document>
    );
}
