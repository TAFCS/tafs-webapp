'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { Download, Loader2, Image as ImageIcon, CheckCircle2, Building2, Layout, Sparkles, Maximize2, X } from 'lucide-react';
import { pdf } from '@react-pdf/renderer';
import { LeavingCertificatePDF, LeavingCertificateData, deepUppercase } from './LeavingCertificatePDF';
import api from '@/lib/api';

interface LeavingCertificateFormProps {
    data: LeavingCertificateData;
}

interface LogoOption {
    id: string;
    name: string;
    subtitle: string;
    url: string;
}

const LOGO_SIZES: { id: 'SMALL' | 'MEDIUM' | 'LARGE' | 'XLARGE'; label: string; scaleText: string }[] = [
    { id: 'SMALL', label: 'Small', scaleText: '80%' },
    { id: 'MEDIUM', label: 'Medium', scaleText: '100%' },
    { id: 'LARGE', label: 'Large', scaleText: '120%' },
    { id: 'XLARGE', label: 'X-Large', scaleText: '140%' },
];

const FOOTER_FONT_SIZES: { id: 'SMALL' | 'MEDIUM' | 'LARGE' | 'XLARGE'; label: string; pt: string }[] = [
    { id: 'SMALL', label: 'Small', pt: '5.5 pt' },
    { id: 'MEDIUM', label: 'Medium', pt: '6.5 pt' },
    { id: 'LARGE', label: 'Large', pt: '7.5 pt' },
    { id: 'XLARGE', label: 'X-Large', pt: '8.5 pt' },
];

const FONT_WEIGHT_STYLES: { id: 'STANDARD' | 'SUPER_BOLD' | 'ULTRA_HEAVY'; label: string; desc: string }[] = [
    { id: 'STANDARD', label: 'Standard Stencil', desc: 'Classic Standard Weight' },
    { id: 'SUPER_BOLD', label: 'Heavy Bold', desc: 'Official Replica (Scanned Sample)' },
    { id: 'ULTRA_HEAVY', label: 'Ultra Heavy', desc: 'Maximum Black Weight' },
];

const LEFT_LOGOS: LogoOption[] = [
    { id: 'DEFAULT', name: 'TAFS Crest', subtitle: 'Official Shield Crest', url: '/logo.png' },
    { id: 'TAFCS', name: 'The American Foundation School', subtitle: 'TAFCS Red Banner Logo', url: '/logo-tafcs.png' },
    { id: 'TAFSAL', name: 'TAFSAL A-Level', subtitle: 'A-Level Segment Logo', url: '/logo-tafsal.png' },
    { id: 'TAFSS', name: 'TAFSS Secondary', subtitle: 'Secondary Segment Logo', url: '/logo-tafss.png' },
    { id: 'TAFSOL', name: 'TAFSOL O-Level', subtitle: 'O-Level Segment Logo', url: '/logo-tafsol.png' },
];

const RIGHT_LOGOS: LogoOption[] = [
    { id: 'FLAG', name: 'Each One Teach One', subtitle: 'US Flag & Motto Header', url: '/logo-each-one-teach-one.png' },
    { id: 'CAMB', name: 'Cambridge Assessment', subtitle: 'Cambridge International', url: '/logo-camb.png' },
];

export default function LeavingCertificateForm({ data: initialData }: LeavingCertificateFormProps) {
    const [formData, setFormData] = useState<LeavingCertificateData>(() => deepUppercase(initialData));
    const [photoBase64, setPhotoBase64] = useState<string | null>(null);
    const [logoBase64Map, setLogoBase64Map] = useState<Record<string, string>>({});
    
    // Logo selector keys
    const [leftLogoId, setLeftLogoId] = useState<string>('DEFAULT');
    const [rightLogoId, setRightLogoId] = useState<string>('FLAG');

    // Logo size keys
    const [leftLogoSize, setLeftLogoSize] = useState<'SMALL' | 'MEDIUM' | 'LARGE' | 'XLARGE'>('MEDIUM');
    const [rightLogoSize, setRightLogoSize] = useState<'SMALL' | 'MEDIUM' | 'LARGE' | 'XLARGE'>('MEDIUM');

    // Campus selection key
    const [campusSelection, setCampusSelection] = useState<'AUTO' | 'ALL' | 'JAUHAR' | 'KANEEZ' | 'NAZIMABAD'>('AUTO');

    // Footer font size
    const [footerFontSize, setFooterFontSize] = useState<'SMALL' | 'MEDIUM' | 'LARGE' | 'XLARGE'>('MEDIUM');

    // Title and Values Boldness Style
    const [fontWeightStyle, setFontWeightStyle] = useState<'STANDARD' | 'SUPER_BOLD' | 'ULTRA_HEAVY'>('SUPER_BOLD');
    
    // Full screen modal state
    const [isHeaderModalOpen, setIsHeaderModalOpen] = useState(false);

    const [isGenerating, setIsGenerating] = useState(false);

    useEffect(() => {
        setFormData(deepUppercase(initialData));
        if (initialData.selected_campus) {
            setCampusSelection(initialData.selected_campus);
        }
        if (initialData.left_logo_size) {
            setLeftLogoSize(initialData.left_logo_size);
        }
        if (initialData.right_logo_size) {
            setRightLogoSize(initialData.right_logo_size);
        }
        if (typeof initialData.footer_font_size === 'string') {
            setFooterFontSize(initialData.footer_font_size as any);
        }
        if (initialData.font_weight_style) {
            setFontWeightStyle(initialData.font_weight_style);
        }
    }, [initialData]);

    // Preload all logo image base64s for reliable PDF embedding
    useEffect(() => {
        let isMounted = true;
        const allUrls = Array.from(new Set([...LEFT_LOGOS.map(l => l.url), ...RIGHT_LOGOS.map(r => r.url)]));
        
        allUrls.forEach(url => {
            fetch(url)
                .then(res => res.blob())
                .then(blob => {
                    const reader = new FileReader();
                    reader.onloadend = () => {
                        if (isMounted && typeof reader.result === 'string') {
                            setLogoBase64Map(prev => ({ ...prev, [url]: reader.result as string }));
                        }
                    };
                    reader.readAsDataURL(blob);
                })
                .catch(() => {});
        });

        if (initialData?.photograph_url) {
            fetch(initialData.photograph_url)
                .then(res => res.blob())
                .then(blob => {
                    const reader = new FileReader();
                    reader.onloadend = () => {
                        if (isMounted && typeof reader.result === 'string') {
                            setPhotoBase64(reader.result as string);
                        }
                    };
                    reader.readAsDataURL(blob);
                })
                .catch(() => {});
        }

        return () => {
            isMounted = false;
        };
    }, [initialData?.photograph_url]);

    /**
     * Certificates do NOT render from `LeavingCertificatePDF` when the backend
     * names a pre-printed blank. The school supplied finished A4 artwork per
     * campus / segment (`slc-formats/slc-*.pdf` on the backend, chosen from the
     * student's campus and class) and the certificate must come out as that exact
     * sheet, so the backend stamps the values onto the blank and hands back the
     * bytes.
     *
     * Everything the artwork already fixes — the heading, both header logos, their
     * sizes, the footer campus address, the footer font size, the title font
     * weight — is therefore not ours to choose here, and those controls are hidden
     * rather than left on screen doing nothing.
     */
    const usesPrintedBlank = Boolean(formData.slc_template);
    const blankPrefix = (formData.slc_template_prefix || 'TAFSAL').toUpperCase();

    const activeLeftUrl = LEFT_LOGOS.find(l => l.id === leftLogoId)?.url || '/logo.png';
    const activeRightUrl = RIGHT_LOGOS.find(r => r.id === rightLogoId)?.url || '/logo-each-one-teach-one.png';

    const handleDownloadPDF = useCallback(async () => {
        setIsGenerating(true);
        try {
            const leftBase64 = logoBase64Map[activeLeftUrl] || activeLeftUrl;
            const rightBase64 = logoBase64Map[activeRightUrl] || activeRightUrl;

            const upperFormData = deepUppercase(formData);

            const pdfData: LeavingCertificateData = {
                ...upperFormData,
                photograph_url: photoBase64 || upperFormData.photograph_url || null,
                logo_url: leftBase64,
                right_logo_url: rightBase64,
                left_logo_id: leftLogoId,
                right_logo_id: rightLogoId,
                left_logo_size: leftLogoSize,
                right_logo_size: rightLogoSize,
                font_weight_style: fontWeightStyle,
                footer_font_size: footerFontSize,
                selected_campus: campusSelection,
            };

            let blob: Blob;
            if (usesPrintedBlank) {
                // The backend owns the blank and the coordinate map; it is sent the
                // values exactly as they stand on this form, edits included. The
                // photograph is deliberately NOT sent — it would put the body past
                // express's 100kb default, and the backend reads it off the CDN URL
                // it already holds. `responseType: 'blob'` matters: the response is
                // PDF bytes, not the usual JSON envelope.
                const { data: filled } = await api.post(
                    `/v1/enrollments/${formData.cc}/leaving-certificate/pdf`,
                    upperFormData,
                    { responseType: 'blob' },
                );
                blob = filled as Blob;
            } else {
                const doc = <LeavingCertificatePDF data={pdfData} />;
                blob = await pdf(doc).toBlob();
            }
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `${usesPrintedBlank ? blankPrefix : 'TAFS'}_Leaving_Certificate_${formData.cc || 'student'}.pdf`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            setTimeout(() => URL.revokeObjectURL(url), 1000);

            if (formData.cc) {
                const fullName = [formData.name?.first, formData.name?.middle, formData.name?.last].filter(Boolean).join(' ') || `CC #${formData.cc}`;
                api.post(`/v1/enrollments/${formData.cc}/log-certificate-generation`, {
                    document_type: 'Leaving Certificate (SLC)',
                    ref_number: formData.slc_number ? `SLC #${formData.slc_number}` : null,
                    note: `Generated Leaving Certificate for ${fullName}`,
                }).catch(() => {});
            }
        } catch (error) {
            console.error('PDF generation failed:', error);
            alert('Failed to generate PDF. Please try again.');
        } finally {
            setIsGenerating(false);
        }
    }, [formData, photoBase64, activeLeftUrl, activeRightUrl, logoBase64Map, campusSelection, footerFontSize, fontWeightStyle, leftLogoId, rightLogoId, leftLogoSize, rightLogoSize, usesPrintedBlank, blankPrefix]);

    // Format display for enrolled campus info
    const studentCampusName = formData.campus_name || 'Enrolled Campus';

    return (
        <div className="max-w-4xl mx-auto bg-white dark:bg-zinc-900 rounded-2xl shadow-xl border border-zinc-200 dark:border-zinc-800 overflow-hidden">
            {/* Header Banner */}
            <div className="bg-gradient-to-r from-red-600 via-red-700 to-red-800 text-white p-6">
                <div className="flex items-center justify-between">
                    <div className="flex items-center gap-4">
                        {/* Student Photo */}
                        <div className="w-16 h-20 rounded-xl overflow-hidden border-2 border-white/40 bg-white/10 flex items-center justify-center shrink-0">
                            {photoBase64 || formData.photograph_url ? (
                                <img
                                    src={photoBase64 || formData.photograph_url || ''}
                                    alt="Student"
                                    className="w-full h-full object-cover"
                                />
                            ) : (
                                <span className="text-[10px] text-white/70 uppercase font-bold text-center">Photo</span>
                            )}
                        </div>
                        <div>
                            <h1 className="text-3xl font-black tracking-tight">The American Foundation School</h1>
                            <p className="text-red-100 text-xs font-semibold uppercase tracking-wider mt-1 flex items-center gap-2">
                                <span className="h-2 w-2 bg-emerald-400 rounded-full animate-pulse" />
                                Student Leaving Certificate (SLC)
                            </p>
                        </div>
                    </div>
                    <div className="text-right space-y-1">
                        <div className="bg-white/15 px-3 py-1 rounded-full backdrop-blur-md border border-white/20 inline-flex items-center gap-2">
                            <span className="text-[11px] font-black text-red-600 bg-white px-2 py-0.5 rounded-full uppercase">CC</span>
                            <span className="font-mono text-xl font-bold">{formData.cc}</span>
                        </div>
                        <p className="text-xs text-red-200 font-bold uppercase tracking-wider">GR: {formData.gr_number || '—'}</p>
                    </div>
                </div>
            </div>

            {/* Quick Metrics Bar */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 p-4 bg-zinc-50 dark:bg-zinc-850 border-b border-zinc-200 dark:border-zinc-800">
                <div>
                    <span className="block text-[10px] font-black text-zinc-400 uppercase">SLC Number</span>
                    <span className="text-[13px] font-bold text-zinc-800 dark:text-zinc-100">{formData.slc_number || '—'}</span>
                </div>
                <div>
                    <span className="block text-[10px] font-black text-zinc-400 uppercase">Enrolled Campus</span>
                    <span className="text-[13px] font-bold text-red-600 dark:text-red-400">{studentCampusName}</span>
                </div>
                <div>
                    <span className="block text-[10px] font-black text-zinc-400 uppercase">Present Class / Level</span>
                    <span className="text-[13px] font-bold text-zinc-800 dark:text-zinc-100">{formData.present_level || '—'} (Sec {formData.section || '—'})</span>
                </div>
                <div>
                    <span className="block text-[10px] font-black text-zinc-400 uppercase">Leaving Date</span>
                    <span className="text-[13px] font-bold text-zinc-800 dark:text-zinc-100">
                        {formData.last_date_of_attendance?.month} {formData.last_date_of_attendance?.day}, {formData.last_date_of_attendance?.year}
                    </span>
                </div>
            </div>

            {/* Editable Certificate Form Controls */}
            <div className="p-6 space-y-8">
                <div className="flex items-center justify-between border-b border-zinc-100 dark:border-zinc-800 pb-3">
                    <h3 className="text-sm font-extrabold text-zinc-900 dark:text-zinc-100 uppercase tracking-tight">
                        Leaving Certificate Customization & Details
                    </h3>
                    <button
                        onClick={handleDownloadPDF}
                        disabled={isGenerating}
                        className="px-4 h-9 bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold flex items-center gap-2 transition-all shadow-md shadow-red-200 dark:shadow-none"
                    >
                        {isGenerating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                        {isGenerating ? 'Generating PDF...' : 'Download Official SLC PDF'}
                    </button>
                </div>

                {/* The pre-printed blank already carries its own header, crests and
                    footer, so the customization panel is replaced by a note saying so. */}
                {usesPrintedBlank && (
                    <div className="bg-indigo-50 dark:bg-indigo-950/30 rounded-2xl p-5 border border-indigo-200/80 dark:border-indigo-900/50 flex items-start gap-3">
                        <Sparkles className="h-4 w-4 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
                        <div className="space-y-1">
                            <p className="text-xs font-extrabold text-indigo-800 dark:text-indigo-300 uppercase tracking-wider">
                                Printed on the official {blankPrefix} blank — {studentCampusName}
                            </p>
                            <p className="text-[11px] font-medium text-indigo-700/90 dark:text-indigo-400/90 leading-relaxed">
                                This certificate is stamped onto the school&apos;s own {blankPrefix} artwork for
                                this campus, so its heading, header logos, crests, campus footer and title styling
                                are already fixed and cannot be changed here. Only the details below are printed.
                            </p>
                        </div>
                    </div>
                )}

                {/* VISUAL LOGO SELECTOR SECTION */}
                {!usesPrintedBlank && (
                <div className="bg-zinc-50 dark:bg-zinc-850/60 rounded-2xl p-5 border border-zinc-200/80 dark:border-zinc-800 space-y-5">
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2 text-red-600 dark:text-red-400">
                            <Sparkles className="h-4 w-4" />
                            <h4 className="text-xs font-extrabold uppercase tracking-wider">Header Logos Customization (Visual Selector)</h4>
                        </div>
                        <span className="text-[10px] font-semibold text-zinc-400">Click any card to select logo</span>
                    </div>

                    {/* Visual Live Header Preview Banner */}
                    <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 shadow-sm">
                        <div className="flex items-center justify-between mb-2">
                            <span className="block text-[10px] font-bold text-zinc-400 uppercase">Live Certificate Header Preview</span>
                            <button
                                type="button"
                                onClick={() => setIsHeaderModalOpen(true)}
                                className="px-2.5 py-1 bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-200 rounded-lg text-[10px] font-extrabold flex items-center gap-1.5 transition-all shadow-sm"
                            >
                                <Maximize2 className="h-3 w-3 text-red-600" />
                                View Full Screen
                            </button>
                        </div>
                        <div className="flex items-center justify-between min-h-16 px-4 py-2 bg-zinc-50 dark:bg-zinc-950 rounded-lg border border-dashed border-zinc-200 dark:border-zinc-800">
                            {/* Left Logo Preview */}
                            <div className="flex items-center justify-start transition-all">
                                <img
                                    src={activeLeftUrl}
                                    alt="Top Left Logo"
                                    className={`object-contain transition-all ${
                                        leftLogoSize === 'SMALL' ? 'h-7' : leftLogoSize === 'LARGE' ? 'h-12' : leftLogoSize === 'XLARGE' ? 'h-15' : 'h-9'
                                    }`}
                                />
                            </div>
                            {/* Document Title Preview */}
                            <div className="text-center px-2">
                                <span className="text-xs font-black uppercase text-zinc-800 dark:text-zinc-100 underline decoration-zinc-400">
                                    {formData.header_title || 'TAFS LEAVING CERTIFICATE'}
                                </span>
                            </div>
                            {/* Right Logo Preview */}
                            <div className="flex items-center justify-end transition-all">
                                <img
                                    src={activeRightUrl}
                                    alt="Top Right Logo"
                                    className={`object-contain transition-all ${
                                        rightLogoSize === 'SMALL' ? 'h-7' : rightLogoSize === 'LARGE' ? 'h-12' : rightLogoSize === 'XLARGE' ? 'h-15' : 'h-9'
                                    }`}
                                />
                            </div>
                        </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        {/* TOP LEFT LOGO VISUAL SELECTOR */}
                        <div className="space-y-3">
                            <div className="flex items-center justify-between">
                                <label className="block text-[11px] font-bold text-zinc-700 dark:text-zinc-300 uppercase">
                                    Top Left Header Logo
                                </label>
                                <select
                                    value={leftLogoId}
                                    onChange={e => setLeftLogoId(e.target.value)}
                                    className="text-[11px] font-semibold bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg px-2 py-1 outline-none cursor-pointer"
                                >
                                    {LEFT_LOGOS.map(logo => (
                                        <option key={logo.id} value={logo.id}>{logo.name}</option>
                                    ))}
                                </select>
                            </div>

                            {/* Visual Cards Grid */}
                            <div className="grid grid-cols-2 gap-2">
                                {LEFT_LOGOS.map(logo => {
                                    const isSelected = leftLogoId === logo.id;
                                    return (
                                        <button
                                            key={logo.id}
                                            type="button"
                                            onClick={() => setLeftLogoId(logo.id)}
                                            className={`p-3 rounded-xl border text-left flex flex-col justify-between transition-all relative ${
                                                isSelected
                                                    ? 'border-red-600 bg-red-50/60 dark:bg-red-950/20 ring-2 ring-red-500/30'
                                                    : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:border-zinc-300'
                                            }`}
                                        >
                                            {isSelected && (
                                                <CheckCircle2 className="h-4 w-4 text-red-600 absolute top-2 right-2" />
                                            )}
                                            <div className="h-10 w-full flex items-center justify-center mb-2 bg-zinc-50 dark:bg-zinc-950 rounded-lg p-1">
                                                <img src={logo.url} alt={logo.name} className="max-h-full max-w-full object-contain" />
                                            </div>
                                            <div>
                                                <span className="block text-[11px] font-extrabold text-zinc-800 dark:text-zinc-200 leading-tight">
                                                    {logo.name}
                                                </span>
                                                <span className="block text-[9px] text-zinc-400 leading-tight mt-0.5 truncate">
                                                    {logo.subtitle}
                                                </span>
                                            </div>
                                        </button>
                                    );
                                })}
                            </div>

                            {/* Left Logo Size Control */}
                            <div className="pt-2">
                                <div className="flex items-center justify-between mb-1.5">
                                    <span className="text-[10px] font-extrabold uppercase text-zinc-500">Left Logo Size</span>
                                    <span className="text-[10px] font-bold text-red-600">
                                        {LOGO_SIZES.find(s => s.id === leftLogoSize)?.label} ({LOGO_SIZES.find(s => s.id === leftLogoSize)?.scaleText})
                                    </span>
                                </div>
                                <div className="grid grid-cols-4 gap-1">
                                    {LOGO_SIZES.map(sizeOpt => {
                                        const isSelected = leftLogoSize === sizeOpt.id;
                                        return (
                                            <button
                                                key={sizeOpt.id}
                                                type="button"
                                                onClick={() => setLeftLogoSize(sizeOpt.id)}
                                                className={`py-1 text-[10px] font-bold rounded-lg transition-all border ${
                                                    isSelected
                                                        ? 'bg-red-600 text-white border-red-600 shadow-sm'
                                                        : 'bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800 hover:border-zinc-300'
                                                }`}
                                            >
                                                {sizeOpt.label}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        </div>

                        {/* TOP RIGHT LOGO VISUAL SELECTOR */}
                        <div className="space-y-3">
                            <div className="flex items-center justify-between">
                                <label className="block text-[11px] font-bold text-zinc-700 dark:text-zinc-300 uppercase">
                                    Top Right Header Logo
                                </label>
                                <select
                                    value={rightLogoId}
                                    onChange={e => setRightLogoId(e.target.value)}
                                    className="text-[11px] font-semibold bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg px-2 py-1 outline-none cursor-pointer"
                                >
                                    {RIGHT_LOGOS.map(logo => (
                                        <option key={logo.id} value={logo.id}>{logo.name}</option>
                                    ))}
                                </select>
                            </div>

                            {/* Visual Cards Grid */}
                            <div className="grid grid-cols-2 gap-2">
                                {RIGHT_LOGOS.map(logo => {
                                    const isSelected = rightLogoId === logo.id;
                                    return (
                                        <button
                                            key={logo.id}
                                            type="button"
                                            onClick={() => setRightLogoId(logo.id)}
                                            className={`p-3 rounded-xl border text-left flex flex-col justify-between transition-all relative ${
                                                isSelected
                                                    ? 'border-red-600 bg-red-50/60 dark:bg-red-950/20 ring-2 ring-red-500/30'
                                                    : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:border-zinc-300'
                                            }`}
                                        >
                                            {isSelected && (
                                                <CheckCircle2 className="h-4 w-4 text-red-600 absolute top-2 right-2" />
                                            )}
                                            <div className="h-10 w-full flex items-center justify-center mb-2 bg-zinc-50 dark:bg-zinc-950 rounded-lg p-1">
                                                <img src={logo.url} alt={logo.name} className="max-h-full max-w-full object-contain" />
                                            </div>
                                            <div>
                                                <span className="block text-[11px] font-extrabold text-zinc-800 dark:text-zinc-200 leading-tight">
                                                    {logo.name}
                                                </span>
                                                <span className="block text-[9px] text-zinc-400 leading-tight mt-0.5 truncate">
                                                    {logo.subtitle}
                                                </span>
                                            </div>
                                        </button>
                                    );
                                })}
                            </div>

                            {/* Right Logo Size Control */}
                            <div className="pt-2">
                                <div className="flex items-center justify-between mb-1.5">
                                    <span className="text-[10px] font-extrabold uppercase text-zinc-500">Right Logo Size</span>
                                    <span className="text-[10px] font-bold text-red-600">
                                        {LOGO_SIZES.find(s => s.id === rightLogoSize)?.label} ({LOGO_SIZES.find(s => s.id === rightLogoSize)?.scaleText})
                                    </span>
                                </div>
                                <div className="grid grid-cols-4 gap-1">
                                    {LOGO_SIZES.map(sizeOpt => {
                                        const isSelected = rightLogoSize === sizeOpt.id;
                                        return (
                                            <button
                                                key={sizeOpt.id}
                                                type="button"
                                                onClick={() => setRightLogoSize(sizeOpt.id)}
                                                className={`py-1 text-[10px] font-bold rounded-lg transition-all border ${
                                                    isSelected
                                                        ? 'bg-red-600 text-white border-red-600 shadow-sm'
                                                        : 'bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800 hover:border-zinc-300'
                                                }`}
                                            >
                                                {sizeOpt.label}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* STENCIL FONT WEIGHT & BOLDNESS SELECTOR */}
                    <div className="pt-4 border-t border-zinc-100 dark:border-zinc-800">
                        <div className="flex items-center justify-between mb-2">
                            <label className="block text-[11px] font-bold text-zinc-700 dark:text-zinc-300 uppercase">
                                Certificate Header Title Font Weight & Boldness
                            </label>
                            <span className="text-[10px] font-black text-red-600 dark:text-red-400">
                                {FONT_WEIGHT_STYLES.find(s => s.id === fontWeightStyle)?.label}
                            </span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                            {FONT_WEIGHT_STYLES.map(opt => {
                                const isSelected = fontWeightStyle === opt.id;
                                return (
                                    <button
                                        key={opt.id}
                                        type="button"
                                        onClick={() => setFontWeightStyle(opt.id)}
                                        className={`p-3 rounded-xl border text-left transition-all relative ${
                                            isSelected
                                                ? 'border-red-600 bg-red-50/60 dark:bg-red-950/20 ring-2 ring-red-500/30'
                                                : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:border-zinc-300'
                                        }`}
                                    >
                                        {isSelected && (
                                            <CheckCircle2 className="h-4 w-4 text-red-600 absolute top-2 right-2" />
                                        )}
                                        <span className={`block text-xs font-black uppercase ${isSelected ? 'text-red-600 dark:text-red-400' : 'text-zinc-800 dark:text-zinc-200'}`}>
                                            {opt.label}
                                        </span>
                                        <span className="block text-[10px] text-zinc-400 mt-0.5 font-medium leading-tight">
                                            {opt.desc}
                                        </span>
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                </div>
                )}

                {/* Section 1: Certificate Numbers & Candidate Name */}
                <div className="space-y-4">
                    <div className="flex items-center gap-2">
                        <span className="h-5 w-5 rounded-full bg-indigo-100 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400 flex items-center justify-center text-[10px] font-black">1</span>
                        <h4 className="text-xs font-bold text-zinc-800 dark:text-zinc-200 uppercase tracking-wider">Basic Info & Identification</h4>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                        {/* The pre-printed blank carries its own heading. */}
                        {!usesPrintedBlank && (
                        <div>
                            <label className="block text-[11px] font-bold text-zinc-400 uppercase mb-1">Certificate Heading</label>
                            <select
                                value={formData.header_prefix || 'TAFS'}
                                onChange={e => {
                                    const selectedPrefix = e.target.value;
                                    setFormData(prev => ({
                                        ...prev,
                                        header_prefix: selectedPrefix,
                                        header_title: `${selectedPrefix} LEAVING CERTIFICATE`,
                                    }));
                                }}
                                className="w-full h-9 px-3 text-xs font-semibold bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl outline-none focus:border-red-500 uppercase cursor-pointer"
                            >
                                <option value="TAFS">TAFS LEAVING CERTIFICATE</option>
                                <option value="TAFCS">TAFCS LEAVING CERTIFICATE</option>
                                <option value="TAFSAL">TAFSAL LEAVING CERTIFICATE</option>
                                <option value="TAFSS">TAFSS LEAVING CERTIFICATE</option>
                                <option value="TAFSOL">TAFSOL LEAVING CERTIFICATE</option>
                            </select>
                        </div>
                        )}
                        <div>
                            <label className="block text-[11px] font-bold text-zinc-400 uppercase mb-1">Registration #</label>
                            <input
                                type="text"
                                value={formData.registration_number || ''}
                                placeholder="Leave blank to print empty"
                                onChange={e => setFormData(prev => ({ ...prev, registration_number: e.target.value.toUpperCase() }))}
                                className="w-full h-9 px-3 text-xs font-semibold bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl outline-none focus:border-red-500 uppercase placeholder:normal-case placeholder:font-medium placeholder:text-zinc-300"
                            />
                        </div>
                        <div>
                            <label className="block text-[11px] font-bold text-zinc-400 uppercase mb-1">SLC #</label>
                            <input
                                type="text"
                                value={formData.slc_number || ''}
                                onChange={e => setFormData(prev => ({ ...prev, slc_number: e.target.value.toUpperCase() }))}
                                className="w-full h-9 px-3 text-xs font-semibold bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl outline-none focus:border-red-500"
                            />
                        </div>
                        <div>
                            <label className="block text-[11px] font-bold text-zinc-400 uppercase mb-1">G. R. #</label>
                            <input
                                type="text"
                                value={formData.gr_number || ''}
                                onChange={e => setFormData(prev => ({ ...prev, gr_number: e.target.value.toUpperCase() }))}
                                className="w-full h-9 px-3 text-xs font-semibold bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl outline-none focus:border-red-500"
                            />
                        </div>
                        <div>
                            <label className="block text-[11px] font-bold text-zinc-400 uppercase mb-1">Computer Code (CC)</label>
                            <input
                                type="text"
                                value={formData.cc || ''}
                                disabled
                                className="w-full h-9 px-3 text-xs font-semibold bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-800 rounded-xl text-zinc-500 cursor-not-allowed"
                            />
                        </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        <div>
                            <label className="block text-[11px] font-bold text-zinc-400 uppercase mb-1">Student Last Name</label>
                            <input
                                type="text"
                                value={formData.name?.last || ''}
                                onChange={e => setFormData(prev => ({ ...prev, name: { ...prev.name, last: e.target.value.toUpperCase() } }))}
                                className="w-full h-9 px-3 text-xs font-semibold bg-white dark:bg-zinc-900 border rounded-xl outline-none uppercase"
                            />
                        </div>
                        <div>
                            <label className="block text-[11px] font-bold text-zinc-400 uppercase mb-1">Student First Name</label>
                            <input
                                type="text"
                                value={formData.name?.first || ''}
                                onChange={e => setFormData(prev => ({ ...prev, name: { ...prev.name, first: e.target.value.toUpperCase() } }))}
                                className="w-full h-9 px-3 text-xs font-semibold bg-white dark:bg-zinc-900 border rounded-xl outline-none uppercase"
                            />
                        </div>
                        <div>
                            <label className="block text-[11px] font-bold text-zinc-400 uppercase mb-1">Student Middle Name</label>
                            <input
                                type="text"
                                value={formData.name?.middle || ''}
                                onChange={e => setFormData(prev => ({ ...prev, name: { ...prev.name, middle: e.target.value.toUpperCase() } }))}
                                className="w-full h-9 px-3 text-xs font-semibold bg-white dark:bg-zinc-900 border rounded-xl outline-none uppercase"
                            />
                        </div>
                    </div>
                </div>

                {/* Section 2: Father Name & Demographics */}
                <div className="space-y-4">
                    <div className="flex items-center gap-2">
                        <span className="h-5 w-5 rounded-full bg-indigo-100 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400 flex items-center justify-center text-[10px] font-black">2</span>
                        <h4 className="text-xs font-bold text-zinc-800 dark:text-zinc-200 uppercase tracking-wider">Guardian & Personal Details</h4>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        <div>
                            <label className="block text-[11px] font-bold text-zinc-400 uppercase mb-1">Father Last Name</label>
                            <input
                                type="text"
                                value={formData.father_name?.last || ''}
                                onChange={e => setFormData(prev => ({ ...prev, father_name: { ...prev.father_name, last: e.target.value.toUpperCase() } }))}
                                className="w-full h-9 px-3 text-xs font-semibold bg-white dark:bg-zinc-900 border rounded-xl outline-none uppercase"
                            />
                        </div>
                        <div>
                            <label className="block text-[11px] font-bold text-zinc-400 uppercase mb-1">Father First Name</label>
                            <input
                                type="text"
                                value={formData.father_name?.first || ''}
                                onChange={e => setFormData(prev => ({ ...prev, father_name: { ...prev.father_name, first: e.target.value.toUpperCase() } }))}
                                className="w-full h-9 px-3 text-xs font-semibold bg-white dark:bg-zinc-900 border rounded-xl outline-none uppercase"
                            />
                        </div>
                        <div>
                            <label className="block text-[11px] font-bold text-zinc-400 uppercase mb-1">Father Middle Name</label>
                            <input
                                type="text"
                                value={formData.father_name?.middle || ''}
                                onChange={e => setFormData(prev => ({ ...prev, father_name: { ...prev.father_name, middle: e.target.value.toUpperCase() } }))}
                                className="w-full h-9 px-3 text-xs font-semibold bg-white dark:bg-zinc-900 border rounded-xl outline-none uppercase"
                            />
                        </div>
                    </div>

                    {/* Date of Birth & Place of Birth */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 p-4 rounded-xl bg-zinc-50/80 dark:bg-zinc-850/40 border border-zinc-200/60 dark:border-zinc-800">
                        {/* Date of Birth */}
                        <div className="space-y-2">
                            <label className="block text-[11px] font-extrabold text-zinc-700 dark:text-zinc-300 uppercase">
                                Date of Birth (DOB)
                            </label>
                            <div className="grid grid-cols-3 gap-2">
                                <div>
                                    <label className="block text-[9px] font-bold text-zinc-400 uppercase mb-0.5">Month</label>
                                    <input
                                        type="text"
                                        placeholder="SEPTEMBER"
                                        value={formData.dob?.month || ''}
                                        onChange={e => setFormData(prev => ({ ...prev, dob: { ...prev.dob, month: e.target.value.toUpperCase() } }))}
                                        className="w-full h-9 px-2.5 text-xs font-semibold bg-white dark:bg-zinc-900 border rounded-xl outline-none uppercase text-center"
                                    />
                                </div>
                                <div>
                                    <label className="block text-[9px] font-bold text-zinc-400 uppercase mb-0.5">Day</label>
                                    <input
                                        type="text"
                                        placeholder="02"
                                        value={formData.dob?.day || ''}
                                        onChange={e => setFormData(prev => ({ ...prev, dob: { ...prev.dob, day: e.target.value.toUpperCase() } }))}
                                        className="w-full h-9 px-2.5 text-xs font-semibold bg-white dark:bg-zinc-900 border rounded-xl outline-none uppercase text-center"
                                    />
                                </div>
                                <div>
                                    <label className="block text-[9px] font-bold text-zinc-400 uppercase mb-0.5">Year</label>
                                    <input
                                        type="text"
                                        placeholder="2010"
                                        value={formData.dob?.year || ''}
                                        onChange={e => setFormData(prev => ({ ...prev, dob: { ...prev.dob, year: e.target.value.toUpperCase() } }))}
                                        className="w-full h-9 px-2.5 text-xs font-semibold bg-white dark:bg-zinc-900 border rounded-xl outline-none uppercase text-center"
                                    />
                                </div>
                            </div>
                        </div>

                        {/* Place of Birth */}
                        <div className="space-y-2">
                            <label className="block text-[11px] font-extrabold text-zinc-700 dark:text-zinc-300 uppercase">
                                Place of Birth
                            </label>
                            <div className="grid grid-cols-3 gap-2">
                                <div>
                                    <label className="block text-[9px] font-bold text-zinc-400 uppercase mb-0.5">Country</label>
                                    <input
                                        type="text"
                                        placeholder="PAKISTAN"
                                        value={formData.place_of_birth?.country || ''}
                                        onChange={e => setFormData(prev => ({ ...prev, place_of_birth: { ...prev.place_of_birth, country: e.target.value.toUpperCase() } }))}
                                        className="w-full h-9 px-2.5 text-xs font-semibold bg-white dark:bg-zinc-900 border rounded-xl outline-none uppercase text-center"
                                    />
                                </div>
                                <div>
                                    <label className="block text-[9px] font-bold text-zinc-400 uppercase mb-0.5">Province</label>
                                    <input
                                        type="text"
                                        placeholder="SINDH"
                                        value={formData.place_of_birth?.province || ''}
                                        onChange={e => setFormData(prev => ({ ...prev, place_of_birth: { ...prev.place_of_birth, province: e.target.value.toUpperCase() } }))}
                                        className="w-full h-9 px-2.5 text-xs font-semibold bg-white dark:bg-zinc-900 border rounded-xl outline-none uppercase text-center"
                                    />
                                </div>
                                <div>
                                    <label className="block text-[9px] font-bold text-zinc-400 uppercase mb-0.5">City</label>
                                    <input
                                        type="text"
                                        placeholder="KARACHI"
                                        value={formData.place_of_birth?.city || ''}
                                        onChange={e => setFormData(prev => ({ ...prev, place_of_birth: { ...prev.place_of_birth, city: e.target.value.toUpperCase() } }))}
                                        className="w-full h-9 px-2.5 text-xs font-semibold bg-white dark:bg-zinc-900 border rounded-xl outline-none uppercase text-center"
                                    />
                                </div>
                            </div>
                        </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                        <div>
                            <label className="block text-[11px] font-bold text-zinc-400 uppercase mb-1">Sex</label>
                            <select
                                value={formData.gender || 'MALE'}
                                onChange={e => setFormData(prev => ({ ...prev, gender: e.target.value.toUpperCase() }))}
                                className="w-full h-9 px-3 text-xs font-semibold bg-white dark:bg-zinc-900 border rounded-xl outline-none"
                            >
                                <option value="MALE">MALE</option>
                                <option value="FEMALE">FEMALE</option>
                            </select>
                        </div>
                        <div>
                            <label className="block text-[11px] font-bold text-zinc-400 uppercase mb-1">Religion</label>
                            <input
                                type="text"
                                value={formData.religion || ''}
                                onChange={e => setFormData(prev => ({ ...prev, religion: e.target.value.toUpperCase() }))}
                                className="w-full h-9 px-3 text-xs font-semibold bg-white dark:bg-zinc-900 border rounded-xl outline-none uppercase"
                            />
                        </div>
                        <div>
                            <label className="block text-[11px] font-bold text-zinc-400 uppercase mb-1">Nationality</label>
                            <input
                                type="text"
                                value={formData.nationality || ''}
                                onChange={e => setFormData(prev => ({ ...prev, nationality: e.target.value.toUpperCase() }))}
                                className="w-full h-9 px-3 text-xs font-semibold bg-white dark:bg-zinc-900 border rounded-xl outline-none uppercase"
                            />
                        </div>
                        <div>
                            <label className="block text-[11px] font-bold text-zinc-400 uppercase mb-1">Identification Mark</label>
                            <input
                                type="text"
                                value={formData.identification_marks || ''}
                                onChange={e => setFormData(prev => ({ ...prev, identification_marks: e.target.value.toUpperCase() }))}
                                className="w-full h-9 px-3 text-xs font-semibold bg-white dark:bg-zinc-900 border rounded-xl outline-none uppercase"
                            />
                        </div>
                    </div>
                </div>

                {/* Section 3: Academic History, Admission & Attendance */}
                <div className="space-y-4">
                    <div className="flex items-center gap-2">
                        <span className="h-5 w-5 rounded-full bg-indigo-100 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400 flex items-center justify-center text-[10px] font-black">3</span>
                        <h4 className="text-xs font-bold text-zinc-800 dark:text-zinc-200 uppercase tracking-wider">Academic History & Admission Details</h4>
                    </div>

                    {/* Last School Attended */}
                    <div>
                        <label className="block text-[11px] font-bold text-zinc-400 uppercase mb-1">Last School Attended</label>
                        <input
                            type="text"
                            value={formData.last_school_attended || ''}
                            onChange={e => setFormData(prev => ({ ...prev, last_school_attended: e.target.value.toUpperCase() }))}
                            className="w-full h-9 px-3 text-xs font-semibold bg-white dark:bg-zinc-900 border rounded-xl outline-none uppercase"
                        />
                    </div>

                    {/* Admission Details: Date of Admission, Scholastic Year, Class Admitted */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 p-4 rounded-xl bg-zinc-50/80 dark:bg-zinc-850/40 border border-zinc-200/60 dark:border-zinc-800">
                        {/* Date of Admission */}
                        <div className="space-y-2">
                            <label className="block text-[11px] font-extrabold text-zinc-700 dark:text-zinc-300 uppercase">
                                Date of Admission
                            </label>
                            <div className="grid grid-cols-3 gap-2">
                                <div>
                                    <label className="block text-[9px] font-bold text-zinc-400 uppercase mb-0.5">Month</label>
                                    <input
                                        type="text"
                                        placeholder="NOVEMBER"
                                        value={formData.date_of_admission?.month || ''}
                                        onChange={e => setFormData(prev => ({ ...prev, date_of_admission: { ...prev.date_of_admission, month: e.target.value.toUpperCase() } }))}
                                        className="w-full h-9 px-2 text-xs font-semibold bg-white dark:bg-zinc-900 border rounded-xl outline-none uppercase text-center"
                                    />
                                </div>
                                <div>
                                    <label className="block text-[9px] font-bold text-zinc-400 uppercase mb-0.5">Day</label>
                                    <input
                                        type="text"
                                        placeholder="12"
                                        value={formData.date_of_admission?.day || ''}
                                        onChange={e => setFormData(prev => ({ ...prev, date_of_admission: { ...prev.date_of_admission, day: e.target.value.toUpperCase() } }))}
                                        className="w-full h-9 px-2 text-xs font-semibold bg-white dark:bg-zinc-900 border rounded-xl outline-none uppercase text-center"
                                    />
                                </div>
                                <div>
                                    <label className="block text-[9px] font-bold text-zinc-400 uppercase mb-0.5">Year</label>
                                    <input
                                        type="text"
                                        placeholder="2025"
                                        value={formData.date_of_admission?.year || ''}
                                        onChange={e => setFormData(prev => ({ ...prev, date_of_admission: { ...prev.date_of_admission, year: e.target.value.toUpperCase() } }))}
                                        className="w-full h-9 px-2 text-xs font-semibold bg-white dark:bg-zinc-900 border rounded-xl outline-none uppercase text-center"
                                    />
                                </div>
                            </div>
                        </div>

                        {/* Scholastic Year (Admitted) */}
                        <div className="space-y-2">
                            <label className="block text-[11px] font-extrabold text-zinc-700 dark:text-zinc-300 uppercase">
                                Scholastic Year (Admitted)
                            </label>
                            <div className="grid grid-cols-2 gap-2">
                                <div>
                                    <label className="block text-[9px] font-bold text-zinc-400 uppercase mb-0.5">From</label>
                                    <input
                                        type="text"
                                        placeholder="2025"
                                        value={formData.scholastic_year_admitted?.from || ''}
                                        onChange={e => setFormData(prev => ({ ...prev, scholastic_year_admitted: { ...prev.scholastic_year_admitted, from: e.target.value.toUpperCase() } }))}
                                        className="w-full h-9 px-2 text-xs font-semibold bg-white dark:bg-zinc-900 border rounded-xl outline-none uppercase text-center"
                                    />
                                </div>
                                <div>
                                    <label className="block text-[9px] font-bold text-zinc-400 uppercase mb-0.5">To</label>
                                    <input
                                        type="text"
                                        placeholder="2026"
                                        value={formData.scholastic_year_admitted?.to || ''}
                                        onChange={e => setFormData(prev => ({ ...prev, scholastic_year_admitted: { ...prev.scholastic_year_admitted, to: e.target.value.toUpperCase() } }))}
                                        className="w-full h-9 px-2 text-xs font-semibold bg-white dark:bg-zinc-900 border rounded-xl outline-none uppercase text-center"
                                    />
                                </div>
                            </div>
                        </div>

                        {/* Level to which child admitted */}
                        <div className="space-y-2">
                            <label className="block text-[11px] font-extrabold text-zinc-700 dark:text-zinc-300 uppercase">
                                Level / Class Admitted
                            </label>
                            <div>
                                <label className="block text-[9px] font-bold text-zinc-400 uppercase mb-0.5">Admitted Level</label>
                                <input
                                    type="text"
                                    placeholder="AS / VIII / JR-I"
                                    value={formData.class_admitted || ''}
                                    onChange={e => setFormData(prev => ({ ...prev, class_admitted: e.target.value.toUpperCase() }))}
                                    className="w-full h-9 px-3 text-xs font-semibold bg-white dark:bg-zinc-900 border rounded-xl outline-none uppercase"
                                />
                            </div>
                        </div>
                    </div>

                    {/* Present Level, Section, Present Scholastic Year, Last Attendance Date */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        <div>
                            <label className="block text-[11px] font-bold text-zinc-400 uppercase mb-1">Present Level / Class</label>
                            <input
                                type="text"
                                value={formData.present_level || ''}
                                onChange={e => setFormData(prev => ({ ...prev, present_level: e.target.value.toUpperCase() }))}
                                className="w-full h-9 px-3 text-xs font-semibold bg-white dark:bg-zinc-900 border rounded-xl outline-none uppercase"
                            />
                        </div>
                        <div>
                            <label className="block text-[11px] font-bold text-zinc-400 uppercase mb-1">Section</label>
                            <input
                                type="text"
                                value={formData.section || ''}
                                onChange={e => setFormData(prev => ({ ...prev, section: e.target.value.toUpperCase() }))}
                                className="w-full h-9 px-3 text-xs font-semibold bg-white dark:bg-zinc-900 border rounded-xl outline-none uppercase"
                            />
                        </div>
                        {/* Scholastic Year (Present) */}
                        <div>
                            <label className="block text-[11px] font-bold text-zinc-400 uppercase mb-1">Scholastic Year (Present)</label>
                            <div className="grid grid-cols-2 gap-2">
                                <input
                                    type="text"
                                    placeholder="2025"
                                    value={formData.scholastic_year_present?.from || ''}
                                    onChange={e => setFormData(prev => ({ ...prev, scholastic_year_present: { ...prev.scholastic_year_present, from: e.target.value.toUpperCase() } }))}
                                    className="w-full h-9 px-2 text-xs font-semibold bg-white dark:bg-zinc-900 border rounded-xl outline-none uppercase text-center"
                                />
                                <input
                                    type="text"
                                    placeholder="2026"
                                    value={formData.scholastic_year_present?.to || ''}
                                    onChange={e => setFormData(prev => ({ ...prev, scholastic_year_present: { ...prev.scholastic_year_present, to: e.target.value.toUpperCase() } }))}
                                    className="w-full h-9 px-2 text-xs font-semibold bg-white dark:bg-zinc-900 border rounded-xl outline-none uppercase text-center"
                                />
                            </div>
                        </div>
                    </div>

                    {/* Last Date of Attendance at this School */}
                    <div className="p-4 rounded-xl bg-zinc-50/80 dark:bg-zinc-850/40 border border-zinc-200/60 dark:border-zinc-800">
                        <label className="block text-[11px] font-extrabold text-zinc-700 dark:text-zinc-300 uppercase mb-2">
                            Last Date of Attendance at this School
                        </label>
                        <AttendanceSourceHint info={initialData.last_attendance} />
                        <div className="grid grid-cols-3 gap-3">
                            <div>
                                <label className="block text-[9px] font-bold text-zinc-400 uppercase mb-0.5">Month</label>
                                <input
                                    type="text"
                                    placeholder="SEPTEMBER"
                                    value={formData.last_date_of_attendance?.month || ''}
                                    onChange={e => setFormData(prev => ({ ...prev, last_date_of_attendance: { ...prev.last_date_of_attendance, month: e.target.value.toUpperCase() } }))}
                                    className="w-full h-9 px-2.5 text-xs font-semibold bg-white dark:bg-zinc-900 border rounded-xl outline-none uppercase text-center"
                                />
                            </div>
                            <div>
                                <label className="block text-[9px] font-bold text-zinc-400 uppercase mb-0.5">Day</label>
                                <input
                                    type="text"
                                    placeholder="21"
                                    value={formData.last_date_of_attendance?.day || ''}
                                    onChange={e => setFormData(prev => ({ ...prev, last_date_of_attendance: { ...prev.last_date_of_attendance, day: e.target.value.toUpperCase() } }))}
                                    className="w-full h-9 px-2.5 text-xs font-semibold bg-white dark:bg-zinc-900 border rounded-xl outline-none uppercase text-center"
                                />
                            </div>
                            <div>
                                <label className="block text-[9px] font-bold text-zinc-400 uppercase mb-0.5">Year</label>
                                <input
                                    type="text"
                                    placeholder="2026"
                                    value={formData.last_date_of_attendance?.year || ''}
                                    onChange={e => setFormData(prev => ({ ...prev, last_date_of_attendance: { ...prev.last_date_of_attendance, year: e.target.value.toUpperCase() } }))}
                                    className="w-full h-9 px-2.5 text-xs font-semibold bg-white dark:bg-zinc-900 border rounded-xl outline-none uppercase text-center"
                                />
                            </div>
                        </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                            <label className="block text-[11px] font-bold text-zinc-400 uppercase mb-1">Reason for Leaving</label>
                            <input
                                type="text"
                                value={formData.reason_for_leaving || ''}
                                onChange={e => setFormData(prev => ({ ...prev, reason_for_leaving: e.target.value.toUpperCase() }))}
                                className="w-full h-9 px-3 text-xs font-semibold bg-white dark:bg-zinc-900 border rounded-xl outline-none uppercase"
                            />
                        </div>
                        <div>
                            <label className="block text-[11px] font-bold text-zinc-400 uppercase mb-1">Remarks</label>
                            <input
                                type="text"
                                value={formData.remarks || ''}
                                onChange={e => setFormData(prev => ({ ...prev, remarks: e.target.value.toUpperCase() }))}
                                className="w-full h-9 px-3 text-xs font-semibold bg-white dark:bg-zinc-900 border rounded-xl outline-none uppercase"
                            />
                        </div>

                        {/* CAMPUS ADDRESS SELECTOR — the pre-printed blank prints its own
                            campus footer, so there is nothing to choose. */}
                        {!usesPrintedBlank && (
                        <div className="col-span-1 md:col-span-2">
                            <label className="block text-[11px] font-bold text-zinc-700 dark:text-zinc-300 uppercase mb-1 flex items-center justify-between">
                                <span>Footer Campus Address Display</span>
                                <span className="text-[10px] text-red-600 font-semibold uppercase">Enrolled: {studentCampusName}</span>
                            </label>
                            <select
                                value={campusSelection}
                                onChange={e => setCampusSelection(e.target.value as any)}
                                className="w-full h-10 px-3 text-xs font-bold bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl outline-none focus:border-red-500 cursor-pointer"
                            >
                                <option value="AUTO">Auto (Show Enrolled Student's Campus: {studentCampusName})</option>
                                <option value="JAUHAR">Gulistan-e-Jauhar Campus Only</option>
                                <option value="KANEEZ">Gulshan-e-Kaneez Fatima Campus Only</option>
                                <option value="NAZIMABAD">North Nazimabad Campus Only</option>
                                <option value="ALL">All 3 Campuses (Full Institutional Footer)</option>
                            </select>
                        </div>
                        )}

                        {/* FOOTER ADDRESS FONT SIZE SELECTOR */}
                        {!usesPrintedBlank && (
                        <div className="col-span-1 md:col-span-2 pt-1 border-t border-zinc-100 dark:border-zinc-800">
                            <div className="flex items-center justify-between mb-2">
                                <label className="block text-[11px] font-bold text-zinc-700 dark:text-zinc-300 uppercase">
                                    Footer Address Font Size
                                </label>
                                <span className="text-[10px] font-black text-red-600 dark:text-red-400">
                                    {FOOTER_FONT_SIZES.find(s => s.id === footerFontSize)?.label} ({FOOTER_FONT_SIZES.find(s => s.id === footerFontSize)?.pt})
                                </span>
                            </div>
                            <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                                {FOOTER_FONT_SIZES.map(opt => {
                                    const isSelected = footerFontSize === opt.id;
                                    return (
                                        <button
                                            key={opt.id}
                                            type="button"
                                            onClick={() => setFooterFontSize(opt.id)}
                                            className={`p-2.5 rounded-xl border text-center transition-all ${
                                                isSelected
                                                    ? 'bg-red-600 text-white border-red-600 shadow-md shadow-red-200 dark:shadow-none'
                                                    : 'bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800 hover:border-zinc-300'
                                            }`}
                                        >
                                            <span className="block text-xs font-bold leading-tight">{opt.label}</span>
                                            <span className={`block text-[10px] mt-0.5 font-medium ${isSelected ? 'text-red-100' : 'text-zinc-400'}`}>
                                                {opt.pt}
                                            </span>
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                        )}
                    </div>
                </div>

                {/* Section 4: Results, Clearance & Promotion */}
                <div className="space-y-4">
                    <div className="flex items-center gap-2">
                        <span className="h-5 w-5 rounded-full bg-indigo-100 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400 flex items-center justify-center text-[10px] font-black">4</span>
                        <h4 className="text-xs font-bold text-zinc-800 dark:text-zinc-200 uppercase tracking-wider">Academic Results, Promotion & Clearance</h4>
                    </div>

                    {/* Result at End of Scholastic Year */}
                    <div className="p-4 rounded-xl bg-zinc-50/80 dark:bg-zinc-850/40 border border-zinc-200/60 dark:border-zinc-800">
                        <label className="block text-[11px] font-extrabold text-zinc-700 dark:text-zinc-300 uppercase mb-2">
                            Result at the End of the Scholastic Year
                        </label>
                        <div className="grid grid-cols-2 gap-3 max-w-sm">
                            <div>
                                <label className="block text-[9px] font-bold text-zinc-400 uppercase mb-0.5">Year From</label>
                                <input
                                    type="text"
                                    placeholder="2025"
                                    value={formData.result_scholastic_year?.from || ''}
                                    onChange={e => setFormData(prev => ({ ...prev, result_scholastic_year: { ...prev.result_scholastic_year, from: e.target.value.toUpperCase() } }))}
                                    className="w-full h-9 px-2.5 text-xs font-semibold bg-white dark:bg-zinc-900 border rounded-xl outline-none uppercase text-center"
                                />
                            </div>
                            <div>
                                <label className="block text-[9px] font-bold text-zinc-400 uppercase mb-0.5">Year To</label>
                                <input
                                    type="text"
                                    placeholder="2026"
                                    value={formData.result_scholastic_year?.to || ''}
                                    onChange={e => setFormData(prev => ({ ...prev, result_scholastic_year: { ...prev.result_scholastic_year, to: e.target.value.toUpperCase() } }))}
                                    className="w-full h-9 px-2.5 text-xs font-semibold bg-white dark:bg-zinc-900 border rounded-xl outline-none uppercase text-center"
                                />
                            </div>
                        </div>
                    </div>

                    {/* a) Passed & Promoted */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        <div className="md:col-span-1">
                            <label className="block text-[11px] font-bold text-zinc-400 uppercase mb-1">a) Passed & Promoted to Level / Class</label>
                            <input
                                type="text"
                                placeholder="AS / A2 / IX"
                                value={formData.passed_promoted_level || ''}
                                onChange={e => setFormData(prev => ({ ...prev, passed_promoted_level: e.target.value.toUpperCase() }))}
                                className="w-full h-9 px-3 text-xs font-semibold bg-white dark:bg-zinc-900 border rounded-xl outline-none uppercase"
                            />
                        </div>
                        <div className="md:col-span-2">
                            <label className="block text-[11px] font-bold text-zinc-400 uppercase mb-1">For the Scholastic Year</label>
                            <div className="grid grid-cols-2 gap-2">
                                <input
                                    type="text"
                                    placeholder="2025"
                                    value={formData.passed_promoted_year?.from || ''}
                                    onChange={e => setFormData(prev => ({ ...prev, passed_promoted_year: { ...prev.passed_promoted_year, from: e.target.value.toUpperCase() } }))}
                                    className="w-full h-9 px-2 text-xs font-semibold bg-white dark:bg-zinc-900 border rounded-xl outline-none uppercase text-center"
                                />
                                <input
                                    type="text"
                                    placeholder="2026"
                                    value={formData.passed_promoted_year?.to || ''}
                                    onChange={e => setFormData(prev => ({ ...prev, passed_promoted_year: { ...prev.passed_promoted_year, to: e.target.value.toUpperCase() } }))}
                                    className="w-full h-9 px-2 text-xs font-semibold bg-white dark:bg-zinc-900 border rounded-xl outline-none uppercase text-center"
                                />
                            </div>
                        </div>
                    </div>

                    {/* b) Resit Subjects */}
                    <div>
                        <label className="block text-[11px] font-bold text-zinc-400 uppercase mb-1">b) The Child Has to Resit in Following Subjects (If Any)</label>
                        <input
                            type="text"
                            placeholder="Leave — or enter subjects"
                            value={formData.resit_subjects || ''}
                            onChange={e => setFormData(prev => ({ ...prev, resit_subjects: e.target.value.toUpperCase() }))}
                            className="w-full h-9 px-3 text-xs font-semibold bg-white dark:bg-zinc-900 border rounded-xl outline-none uppercase"
                        />
                    </div>

                    {/* c) Detained in Level */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        <div className="md:col-span-1">
                            <label className="block text-[11px] font-bold text-zinc-400 uppercase mb-1">c) Detained in Level / Class (If Any)</label>
                            <input
                                type="text"
                                placeholder="—"
                                value={formData.detained_level || ''}
                                onChange={e => setFormData(prev => ({ ...prev, detained_level: e.target.value.toUpperCase() }))}
                                className="w-full h-9 px-3 text-xs font-semibold bg-white dark:bg-zinc-900 border rounded-xl outline-none uppercase"
                            />
                        </div>
                        <div className="md:col-span-2">
                            <label className="block text-[11px] font-bold text-zinc-400 uppercase mb-1">For the Scholastic Year</label>
                            <div className="grid grid-cols-2 gap-2">
                                <input
                                    type="text"
                                    placeholder="—"
                                    value={formData.detained_year?.from || ''}
                                    onChange={e => setFormData(prev => ({ ...prev, detained_year: { ...prev.detained_year, from: e.target.value.toUpperCase() } }))}
                                    className="w-full h-9 px-2 text-xs font-semibold bg-white dark:bg-zinc-900 border rounded-xl outline-none uppercase text-center"
                                />
                                <input
                                    type="text"
                                    placeholder="—"
                                    value={formData.detained_year?.to || ''}
                                    onChange={e => setFormData(prev => ({ ...prev, detained_year: { ...prev.detained_year, to: e.target.value.toUpperCase() } }))}
                                    className="w-full h-9 px-2 text-xs font-semibold bg-white dark:bg-zinc-900 border rounded-xl outline-none uppercase text-center"
                                />
                            </div>
                        </div>
                    </div>

                    {/* School Dues */}
                    <div>
                        <label className="block text-[11px] font-bold text-zinc-400 uppercase mb-1">TAFSAL Dues (If Any)</label>
                        <input
                            type="text"
                            placeholder="—"
                            value={formData.school_dues || ''}
                            onChange={e => setFormData(prev => ({ ...prev, school_dues: e.target.value.toUpperCase() }))}
                            className="w-full h-9 px-3 text-xs font-semibold bg-white dark:bg-zinc-900 border rounded-xl outline-none uppercase"
                        />
                    </div>
                </div>

                {/* Section 5: Signatures & Issue Date */}
                <div className="space-y-4">
                    <div className="flex items-center gap-2">
                        <span className="h-5 w-5 rounded-full bg-indigo-100 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400 flex items-center justify-center text-[10px] font-black">5</span>
                        <h4 className="text-xs font-bold text-zinc-800 dark:text-zinc-200 uppercase tracking-wider">Signatures & Certificate Issue Date</h4>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        <div>
                            <label className="block text-[11px] font-bold text-zinc-400 uppercase mb-1">Prepared By</label>
                            <input
                                type="text"
                                value={formData.prepared_by || ''}
                                onChange={e => setFormData(prev => ({ ...prev, prepared_by: e.target.value.toUpperCase() }))}
                                className="w-full h-9 px-3 text-xs font-semibold bg-white dark:bg-zinc-900 border rounded-xl outline-none uppercase"
                            />
                        </div>
                        <div>
                            <label className="block text-[11px] font-bold text-zinc-400 uppercase mb-1">Rechecked By</label>
                            <input
                                type="text"
                                value={formData.rechecked_by || ''}
                                onChange={e => setFormData(prev => ({ ...prev, rechecked_by: e.target.value.toUpperCase() }))}
                                className="w-full h-9 px-3 text-xs font-semibold bg-white dark:bg-zinc-900 border rounded-xl outline-none uppercase"
                            />
                        </div>
                        <div>
                            <label className="block text-[11px] font-bold text-zinc-400 uppercase mb-1">Posted By</label>
                            <input
                                type="text"
                                value={formData.posted_by || ''}
                                onChange={e => setFormData(prev => ({ ...prev, posted_by: e.target.value.toUpperCase() }))}
                                className="w-full h-9 px-3 text-xs font-semibold bg-white dark:bg-zinc-900 border rounded-xl outline-none uppercase"
                            />
                        </div>
                        <div>
                            <label className="block text-[11px] font-bold text-zinc-400 uppercase mb-1">Lead Teacher</label>
                            <input
                                type="text"
                                value={formData.class_teacher || ''}
                                onChange={e => setFormData(prev => ({ ...prev, class_teacher: e.target.value.toUpperCase() }))}
                                className="w-full h-9 px-3 text-xs font-semibold bg-white dark:bg-zinc-900 border rounded-xl outline-none uppercase"
                            />
                        </div>
                        <div>
                            <label className="block text-[11px] font-bold text-zinc-400 uppercase mb-1">Programme Directress</label>
                            <input
                                type="text"
                                value={formData.programme_directress || ''}
                                onChange={e => setFormData(prev => ({ ...prev, programme_directress: e.target.value.toUpperCase() }))}
                                className="w-full h-9 px-3 text-xs font-semibold bg-white dark:bg-zinc-900 border rounded-xl outline-none uppercase"
                            />
                        </div>
                        <div>
                            <label className="block text-[11px] font-bold text-zinc-400 uppercase mb-1">Issue Day</label>
                            <input
                                type="text"
                                value={formData.day || ''}
                                onChange={e => setFormData(prev => ({ ...prev, day: e.target.value.toUpperCase() }))}
                                className="w-full h-9 px-3 text-xs font-semibold bg-white dark:bg-zinc-900 border rounded-xl outline-none uppercase"
                            />
                        </div>
                        <div>
                            <label className="block text-[11px] font-bold text-zinc-400 uppercase mb-1">Issue Date</label>
                            <input
                                type="text"
                                value={formData.date || ''}
                                onChange={e => setFormData(prev => ({ ...prev, date: e.target.value.toUpperCase() }))}
                                className="w-full h-9 px-3 text-xs font-semibold bg-white dark:bg-zinc-900 border rounded-xl outline-none uppercase"
                            />
                        </div>
                    </div>
                </div>

                {/* Bottom Action */}
                <div className="pt-4 flex justify-end">
                    <button
                        onClick={handleDownloadPDF}
                        disabled={isGenerating}
                        className="px-6 h-11 bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white rounded-xl text-xs font-extrabold flex items-center gap-2 transition-all shadow-lg shadow-red-200 dark:shadow-none"
                    >
                        {isGenerating ? <Loader2 className="h-5 w-5 animate-spin" /> : <Download className="h-5 w-5" />}
                        {isGenerating ? 'Generating PDF...' : 'Download Official SLC PDF'}
                    </button>
                </div>
            </div>

            {/* FULL SCREEN HEADER PREVIEW MODAL */}
            {isHeaderModalOpen && (
                <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4 md:p-8 animate-in fade-in duration-200">
                    <div className="bg-white dark:bg-zinc-900 rounded-3xl max-w-4xl w-full p-6 md:p-8 shadow-2xl border border-zinc-200 dark:border-zinc-800 space-y-6 relative">
                        {/* Modal Header */}
                        <div className="flex items-center justify-between border-b border-zinc-100 dark:border-zinc-800 pb-4">
                            <div className="flex items-center gap-2.5">
                                <div className="p-2 bg-red-50 dark:bg-red-950/40 text-red-600 rounded-xl">
                                    <Maximize2 className="h-5 w-5" />
                                </div>
                                <div>
                                    <h3 className="text-base font-black text-zinc-900 dark:text-zinc-100 uppercase tracking-tight">
                                        Full Screen Certificate Header Preview
                                    </h3>
                                    <p className="text-xs text-zinc-400 font-medium">Real-time proportions as printed on official A4 SLC PDF</p>
                                </div>
                            </div>
                            <button
                                onClick={() => setIsHeaderModalOpen(false)}
                                className="h-9 w-9 rounded-full bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 flex items-center justify-center text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 transition-all"
                            >
                                <X className="h-5 w-5" />
                            </button>
                        </div>

                        {/* High-Res Full Header Canvas */}
                        <div className="bg-white p-8 md:p-10 rounded-2xl border border-zinc-200 shadow-inner space-y-4">
                            <div className="flex items-center justify-between h-28 border-b border-zinc-200 pb-4">
                                {/* Left Logo */}
                                <div className="h-24 w-52 flex items-center justify-start">
                                    <img src={activeLeftUrl} alt="Top Left Logo" className="max-h-full max-w-full object-contain" />
                                </div>
                                {/* Header Title */}
                                <div className="text-center px-4">
                                    <h2 className="text-xl md:text-2xl font-black uppercase text-black underline tracking-wide">
                                        {formData.header_title || 'TAFS LEAVING CERTIFICATE'}
                                    </h2>
                                </div>
                                {/* Right Logo */}
                                <div className="h-24 w-56 flex items-center justify-end">
                                    <img src={activeRightUrl} alt="Top Right Logo" className="max-h-full max-w-full object-contain" />
                                </div>
                            </div>

                            <div className="flex items-center justify-between text-[11px] text-zinc-400 font-semibold pt-2">
                                <span>Left Logo: {LEFT_LOGOS.find(l => l.id === leftLogoId)?.name}</span>
                                <span className="italic">Exact A4 Header Proportion Mockup</span>
                                <span>Right Logo: {RIGHT_LOGOS.find(r => r.id === rightLogoId)?.name}</span>
                            </div>
                        </div>

                        {/* Modal Footer Actions */}
                        <div className="flex items-center justify-between pt-2">
                            <button
                                onClick={() => setIsHeaderModalOpen(false)}
                                className="px-5 h-11 bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-200 text-xs font-extrabold rounded-xl transition-all"
                            >
                                Close Preview
                            </button>
                            <button
                                onClick={() => {
                                    setIsHeaderModalOpen(false);
                                    handleDownloadPDF();
                                }}
                                disabled={isGenerating}
                                className="px-6 h-11 bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white rounded-xl text-xs font-extrabold flex items-center gap-2 transition-all shadow-lg shadow-red-200 dark:shadow-none"
                            >
                                {isGenerating ? <Loader2 className="h-5 w-5 animate-spin" /> : <Download className="h-5 w-5" />}
                                {isGenerating ? 'Generating PDF...' : 'Download Official SLC PDF'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

/**
 * TAFSD-596: tells staff where the last date of attendance came from, so a
 * wrong date is easy to spot and correct before printing.
 */
function AttendanceSourceHint({ info }: { info?: LeavingCertificateData['last_attendance'] }) {
    if (!info) return null;
    if (!info.found || !info.date) {
        return (
            <p className="mb-2 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                No attendance found for this student, so today&apos;s date is filled in. Check it before printing.
            </p>
        );
    }
    const day = new Date(`${info.date}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
    const how = info.source?.toUpperCase() === 'BIOMETRIC' ? 'biometric punch' : 'marked by hand';
    return (
        <p className="mb-2 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
            From attendance: last present on {day} ({how}).
        </p>
    );
}
