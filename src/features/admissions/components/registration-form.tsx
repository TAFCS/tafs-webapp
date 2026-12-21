"use client";

import { useRef, useState, useEffect, useCallback } from "react";
import { ChevronLeft, ChevronRight, Save, CheckCircle, AlertCircle, Loader2, CreditCard, Calendar, Eye, Camera, X, Plus, GraduationCap, BookOpen, ShieldCheck, Star, Award, BookText, Trash2, History, Play } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useSelector, useDispatch } from "react-redux";
import { RootState, AppDispatch } from "@/src/store/store";
import { fetchClasses } from "@/src/store/slices/classesSlice";
import { fetchCampuses } from "@/src/store/slices/campusesSlice";
import api from "@/lib/api";
import Image from "next/image";
import LogoImage from "@/public/logo.png";
import { StudentProfileModal } from "@/src/features/students/components/student-profile-modal";
import { StudentListItem } from "@/src/store/slices/studentsSlice";
import { GRADE_NAME_TO_CODE, getCurrentAcademicYearForSystem, isClassOffered, resolveClassIdFromGrade } from "@/lib/fee-utils";
import { QuickAdmissionsPopup } from "./quick-admissions-popup";
import { SiblingDiscountNotice } from "@/components/student-fees/SiblingDiscountNotice";
import { getSiblingDiscountForFamily, type SiblingDiscount } from "@/lib/sibling-discount.service";
import { CountryCodeSelect } from "@/components/inputs/CountryCodeSelect";
import { useRegistrationAccess } from "@/hooks/use-registration-access";
import { useScopedCampusPicker } from "@/hooks/use-scoped-campus-picker";
import { useGrSeries } from "@/hooks/use-gr-series";
import toast from "react-hot-toast";
import { VideoDemoModal } from "@/components/VideoDemoModal";
import { directCdnUrl } from "@/lib/media-url";
import { admissionErrMsg, admissionTestsService, type TestSkipCode } from "@/lib/admission-tests.service";
import { AdmissionTestGate, type GateChoice } from "./admission-test-gate";
import {
    DocumentFilingReport,
    RegistrationDocumentsSection,
    fileRegistrationDocuments,
    guardianIdsFrom,
    type DocSlots,
    type FilingState,
} from "./registration-documents";

const DEFAULT_REGISTRATION_DEMO_VIDEO_URL =
    "https://tafs-assets.sgp1.cdn.digitaloceanspaces.com/demos/registration-form/registration-form-demo.mp4";

const registrationDemoVideoUrl =
    process.env.NEXT_PUBLIC_REGISTRATION_FORM_DEMO_VIDEO_URL?.trim() || DEFAULT_REGISTRATION_DEMO_VIDEO_URL;

const isNA = (v: any) => v === "N/A" || v === "021-N/A";

const stripPhonePrefix = (phone: string) => {
    if (!phone || typeof phone !== 'string') return "";
    let cleaned = phone.trim();
    if (cleaned.startsWith("+92")) cleaned = cleaned.slice(3);
    if (cleaned.startsWith("021-")) cleaned = cleaned.slice(4);
    else if (cleaned.startsWith("021")) cleaned = cleaned.slice(3);
    // Remove any remaining leading hyphen or spaces
    return cleaned.replace(/^[\s-]+/, "");
};


const FIELD_TO_NA_CHECKBOX: Record<string, string> = {
    identificationMarks: 'isIdentificationMarksNA',
    discipline: 'isDisciplineNA',
    postalCode: 'isPostalCodeNA',
    homePhone: 'isHomePhoneNA',
    candidatePhone: 'isCandidatePhoneNA',
    candidateEmail: 'isCandidateEmailNA',
    fatherPhone: 'isFatherPhoneNA',
    fatherEmail: 'isFatherEmailNA',
    fatherFax: 'isFatherFaxNA',
    motherPhone: 'isMotherPhoneNA',
    motherEmail: 'isMotherEmailNA',
    motherFax: 'isMotherFaxNA',
    emergencyContactName: 'isEmergencyContactNameNA',
};

const A_LEVEL_SUBJECTS_GROUP_A = [
    { name: "BIOLOGY", code: "9700" },
    { name: "CHEMISTRY", code: "9701" },
    { name: "PHYSICS", code: "9702" },
    { name: "MATHEMATICS", code: "9709" },
    { name: "URDU", code: "9686" },
    { name: "COMPUTER SCIENCE", code: "9618" },
    { name: "SOCIOLOGY", code: "9699" },
];

const A_LEVEL_SUBJECTS_GROUP_B = [
    { name: "ACCOUNTING", code: "9706" },
    { name: "BUSINESS", code: "9707" },
    { name: "ECONOMICS", code: "9708" },
    { name: "MATHEMATICS", code: "9709" },
    { name: "URDU", code: "9686" },
    { name: "COMPUTER SCIENCE", code: "9618" },
    { name: "SOCIOLOGY", code: "9699" },
];

const INITIAL_FORM_DATA = {
    campusId: "",
    candidateName: "", fatherName: "", motherName: "",
    candidateCnic: "", fatherCnic: "", motherCnic: "",
    dobDay: "", dobMonth: "", dobYear: "",
    nationalityPakistani: true, nationalityOther: "",
    gender: "", religion: "", identificationMarks: "", isIdentificationMarksNA: false,
    birthCountry: "", birthProvince: "", birthCity: "",
    ageYears: "",
    previousSchools: [{ id: 1, name: "", location: "", classStudiedFrom: "", classStudiedTo: "", reasonForLeaving: "" }],
    admissionSystem: "", admissionLevel: "", discipline: "", isDisciplineNA: false,
    houseNo: "", areaBlock: "", city: "", postalCode: "", isPostalCodeNA: false, province: "", country: "", 
    homePhoneCountryCode: "021", homePhone: "", isHomePhoneNA: false,
    homeAddress: "", fatherPrimaryPhoneCountryCode: "+92", motherPrimaryPhoneCountryCode: "+92", emergencyPrimaryPhoneCountryCode: "+92",
    candidatePhone: "", isCandidatePhoneNA: false, 
    candidateEmail: "", isCandidateEmailNA: false, 
    fatherPhone: "", isFatherPhoneNA: false, 
    fatherEmail: "", isFatherEmailNA: false, 
    fatherFax: "", isFatherFaxNA: false,
    motherPhone: "", isMotherPhoneNA: false,
    motherEmail: "", isMotherEmailNA: false,
    motherFax: "", isMotherFaxNA: false,
    isFatherWhatsapp: true, fatherWhatsapp: "",
    isMotherWhatsapp: true, motherWhatsapp: "",
    emergencyContactType: "other", // Added for selection logic
    emergencyContactName: "", isEmergencyContactNameNA: false,
    emergencyContactPhone: "", emergencyRelationship: "",
    testDay: "", testDate: "", testTime: "", testLevel: "",
    // New: Staged files for upload
    photographFile: null as File | null,
    fatherPhotoFile: null as File | null,
    motherPhotoFile: null as File | null,
    flags: [] as Array<{ id: string; reminderDate: string; description: string }>,
    isCandidateCnicForeign: false,
    isFatherCnicForeign: false,
    isMotherCnicForeign: false,
    isFatherPhoneForeign: false,
    isMotherPhoneForeign: false,
    fatherPhotoUrl: "",
    motherPhotoUrl: "",
    fatherAdditionalPhones: [] as Array<{ id: string; label: string; number: string }>,
    motherAdditionalPhones: [] as Array<{ id: string; label: string; number: string }>,
    emergencyAdditionalPhones: [] as Array<{ id: string; label: string; number: string }>,
    // A-Level Fields
    preferredALevelSubjectsGroupA: [] as string[],
    preferredALevelSubjectsGroupB: [] as string[],
    oLevelResultCounts: { astar: "", a: "", b: "", c: "", d: "", e: "" },
    oLevelSubjectsDetails: [{ id: 1, subject: "", subjectCode: "", mockGrade: "", caieGrade: "" }],
    mockResultCounts: { astar: "", a: "", b: "", c: "", d: "", e: "" },
    mockSubjectsDetails: [{ id: 101, subject: "", subjectCode: "", mockGrade: "" }],
    o2ResultCounts: { astar: "", a: "", b: "", c: "", d: "", e: "" },
    o2SubjectsDetails: [{ id: 201, subject: "", subjectCode: "", mockGrade: "" }],
};

import { memo } from "react";

/** TAFSD-753: the passed admission test this registration comes from. */
type LinkedTest = { id: number; app_no: string; full_name: string; offered_class: string | null; photo_url: string | null };

/** The form's system and grade name for a class code (the offered class of a test). */
function gradeForClassCode(code: string): { system: "cambridge" | "secondary" | "alevel"; name: string } | null {
    const norm = (v: string) => v.replace(/[-\s]/g, "").toUpperCase();
    const target = norm(code);
    const lists = {
        cambridge: ["EY-I", "EY-II", "EY-III", "JR-I", "JR-II", "JR-III", "JR-IV", "JR-V", "SR-I", "SR-II", "SR-III", "O-I", "O-II", "O-III"],
        secondary: ["VI", "VII", "VIII", "IX", "X"],
        alevel: ["AS Level", "A2 Level"],
    } as const;
    for (const system of ["cambridge", "secondary", "alevel"] as const) {
        const name = lists[system].find((n) => norm(GRADE_NAME_TO_CODE[n] || n) === target || norm(n) === target);
        if (name) return { system, name };
    }
    return null;
}

/** A booked phone (03001234567 or 923001234567) as the form's +92 field takes it: 3001234567. */
function phoneForForm(phone: string | null): string | null {
    const d = (phone ?? "").replace(/\D/g, "");
    if (/^03\d{9}$/.test(d)) return d.slice(1);
    if (/^923\d{9}$/.test(d)) return d.slice(2);
    return null;
}

const RegistrationPhotoBox = memo(function RegistrationPhotoBox({ 
    label, 
    file, 
    existingUrl,
    onChange, 
    className = "" 
}: { 
    label: string; 
    file: File | null; 
    existingUrl?: string | null;
    onChange: (file: File | null) => void;
    className?: string;
}) {
    const inputRef = useRef<HTMLInputElement>(null);
    const [previewUrl, setPreviewUrl] = useState<string | null>(null);

    useEffect(() => {
        if (!file) {
            setPreviewUrl(null);
            return;
        }

        const url = URL.createObjectURL(file);
        setPreviewUrl(url);

        return () => {
            URL.revokeObjectURL(url);
        };
    }, [file]);

    const proxiedExistingUrl = directCdnUrl(existingUrl);

    return (
        <div 
            onClick={() => inputRef.current?.click()}
            className={`relative group border-2 border-dashed border-zinc-300 dark:border-zinc-700 rounded-lg flex flex-col items-center justify-center bg-zinc-50 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400 text-center cursor-pointer hover:bg-zinc-100 dark:hover:bg-zinc-700/50 hover:border-primary transition-all overflow-hidden ${className}`}
        >
            {previewUrl || proxiedExistingUrl ? (
                <>
                    <img src={previewUrl || proxiedExistingUrl!} alt={label} className="w-full h-full object-cover" />
                    <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                        <div className="flex flex-col items-center gap-2">
                            <Camera className="h-5 w-5 text-white" />
                            <span className="text-[8px] font-black uppercase text-white tracking-widest bg-black/50 px-2 py-0.5 rounded">
                                {previewUrl ? 'Change New' : 'Upload New'}
                            </span>
                        </div>
                    </div>
                </>
            ) : (
                <div className="flex flex-col items-center gap-1 p-2">
                    <Camera className="h-5 w-5 text-zinc-400" />
                    <span className="text-[10px] leading-tight font-bold uppercase" dangerouslySetInnerHTML={{ __html: label }} />
                </div>
            )}
            
            {file && (
                <button 
                    onClick={(e) => { e.stopPropagation(); onChange(null); }}
                    className="absolute top-1 right-1 p-1 bg-rose-500 text-white rounded-full opacity-0 group-hover:opacity-100 transition-opacity shadow-sm hover:scale-110 active:scale-95"
                    title="Remove selected file"
                >
                    <X className="h-3 w-3" />
                </button>
            )}

            <input 
                type="file" 
                ref={inputRef} 
                className="hidden" 
                accept="image/*" 
                onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) onChange(f);
                }} 
            />
        </div>
    );
});

export function RegistrationForm() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const dispatch = useDispatch<AppDispatch>();
    const { items: classes, isLoading: isClassesLoading } = useSelector((state: RootState) => state.classes);
    const { items: campuses, isLoading: isCampusesLoading } = useSelector((state: RootState) => state.campuses);
    const [currentStep, setCurrentStep] = useState(1);
    const [fetchingCnic, setFetchingCnic] = useState<"father" | "mother" | null>(null);
    // TAFSD-757: the family a parent's CNIC found, and its sibling discount
    // (which child this will be, the % of MTF). Shown only, never applied.
    const [siblingFamilyId, setSiblingFamilyId] = useState<number | null>(null);
    const [siblingDiscount, setSiblingDiscount] = useState<SiblingDiscount | null>(null);
    const [siblingLoading, setSiblingLoading] = useState(false);

    useEffect(() => {
        if (siblingFamilyId == null) {
            setSiblingDiscount(null);
            return;
        }
        let cancelled = false;
        setSiblingLoading(true);
        getSiblingDiscountForFamily(siblingFamilyId)
            .then((result) => { if (!cancelled) setSiblingDiscount(result); })
            .catch(() => { if (!cancelled) setSiblingDiscount(null); })
            .finally(() => { if (!cancelled) setSiblingLoading(false); });
        return () => { cancelled = true; };
    }, [siblingFamilyId]);
    // TAFSD-597: default to the current session of the chosen system (Cambridge
    // and A-Level start in August, Secondary in April). It follows the system
    // until someone picks a year or a saved record brings one.
    const [academicYear, setAcademicYear] = useState(() => getCurrentAcademicYearForSystem(null));
    const academicYearChosenRef = useRef(false);
    const [showYearDropdown, setShowYearDropdown] = useState(false);
    const [baseYear, setBaseYear] = useState(() => parseInt(getCurrentAcademicYearForSystem(null), 10) - 1);
    const yearDropdownRef = useRef<HTMLDivElement>(null);

    const isMetadataLoading = (isClassesLoading && classes.length === 0) || (isCampusesLoading && campuses.length === 0);

    useEffect(() => {
        if (classes.length === 0 && !isClassesLoading) {
            dispatch(fetchClasses());
        }
        if (campuses.length === 0 && !isCampusesLoading) {
            dispatch(fetchCampuses());
        }

        const handleClickOutside = (e: MouseEvent) => {
            if (yearDropdownRef.current && !yearDropdownRef.current.contains(e.target as Node)) {
                setShowYearDropdown(false);
            }
        };
        document.addEventListener("mousedown", handleClickOutside);
        return () => document.removeEventListener("mousedown", handleClickOutside);
    }, [dispatch, classes.length, campuses.length, isClassesLoading, isCampusesLoading]);

    const [formData, setFormData] = useState(INITIAL_FORM_DATA);
    // TAFSD-597: Secondary changes session in April, Cambridge in August, so the
    // default moves with the system picked in section 3.
    useEffect(() => {
        if (academicYearChosenRef.current) return;
        setAcademicYear(getCurrentAcademicYearForSystem(formData.admissionSystem));
    }, [formData.admissionSystem]);
    const access = useRegistrationAccess();
    // A campus-scoped caller may only register into a campus they can act on
    // (the API refuses anything else, and a missing campus for them).
    const campusPicker = useScopedCampusPicker(campuses);
    const lockedCampusId = campusPicker.lockedCampus?.id;
    useEffect(() => {
        if (lockedCampusId != null && !formData.campusId) {
            setFormData(prev => ({ ...prev, campusId: String(lockedCampusId) }));
        }
    }, [lockedCampusId, formData.campusId]);
    const [cnicTouched, setCnicTouched] = useState(false);

    const selectedCampus = campuses.find(c => String(c.id) === String(formData.campusId));

    const cambridgeClasses = ['EY-I', 'EY-II', 'EY-III', 'JR-I', 'JR-II', 'JR-III', 'JR-IV', 'JR-V', 'SR-I', 'SR-II', 'SR-III', 'O-I', 'O-II', 'O-III']
        .filter(cls => !formData.campusId || isClassOffered(cls, selectedCampus?.offered_classes));

    const secondaryClasses = ['VI', 'VII', 'VIII', 'IX', 'X']
        .filter(cls => !formData.campusId || isClassOffered(cls, selectedCampus?.offered_classes));

    const aLevelClasses = ['AS Level', 'A2 Level']
        .filter(cls => !formData.campusId || isClassOffered(cls, selectedCampus?.offered_classes));

    const hasCambridge = cambridgeClasses.length > 0;
    const hasSecondary = secondaryClasses.length > 0;
    const hasALevel = aLevelClasses.length > 0;

    // Auto-calculate age from DOB
    useEffect(() => {
        const { dobDay, dobMonth, dobYear } = formData;
        if (dobDay && dobMonth && dobYear && dobYear.length === 4) {
            const day = parseInt(dobDay);
            const month = parseInt(dobMonth);
            const year = parseInt(dobYear);

            if (day > 0 && day <= 31 && month > 0 && month <= 12 && year > 1900) {
                const birthDate = new Date(year, month - 1, day);
                const today = new Date();

                if (!isNaN(birthDate.getTime())) {
                    let age = today.getFullYear() - birthDate.getFullYear();
                    const m = today.getMonth() - birthDate.getMonth();
                    if (m < 0 || (m === 0 && today.getDate() < birthDate.getDate())) {
                        age--;
                    }
                    
                    const ageStr = Math.max(0, age).toString();
                    if (formData.ageYears !== ageStr) {
                        setFormData(prev => ({ ...prev, ageYears: ageStr }));
                    }
                }
            }
        }
    }, [formData.dobDay, formData.dobMonth, formData.dobYear, formData.ageYears]);



    const formatCNIC = (value: string) => {
        const digits = value.replace(/\D/g, "").slice(0, 13);
        let formatted = digits;
        if (digits.length > 5) formatted = digits.slice(0, 5) + "-" + digits.slice(5);
        if (digits.length > 12) formatted = formatted.slice(0, 13) + "-" + formatted.slice(13);
        return formatted;
    };

    const formatPhone = (value: string) => {
        let digits = value.replace(/\D/g, "");
        if (digits.startsWith("92")) digits = digits.slice(2);
        if (digits.startsWith("0")) digits = digits.slice(1);
        return digits.slice(0, 10);
    };

    const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
        const { name, value, type } = e.target;
        const checked = (e.target as HTMLInputElement).checked;

        // 1. Handle CNIC formatting
        if (name === "fatherCnic" || name === "motherCnic" || name === "candidateCnic") {
            const isForeign = name === "fatherCnic" ? formData.isFatherCnicForeign : 
                              name === "motherCnic" ? formData.isMotherCnicForeign : 
                              formData.isCandidateCnicForeign;
            if (isForeign) {
                setFormData(prev => ({ ...prev, [name]: value.toUpperCase() }));
                // No auto-fetch for foreign CNIC as it doesn't match standard format
                return;
            }
            const formatted = formatCNIC(value);
            setFormData(prev => ({ ...prev, [name]: formatted }));
            
            if (name === "candidateCnic") return; // Don't fetch guardian data for candidate
            
            // Auto-fetch if 13 digits are reached (local) or any input (foreign)
            const digits = formatted.replace(/\D/g, "");
            if (digits.length === 13 || isForeign) {
                fetchGuardianData(name === "fatherCnic" ? "father" : "mother", formatted);
            }
            return;
        }

        // 2. Handle Phones, WhatsApp, and Fax (Numeric/Symbolic)
        if (name.toLowerCase().includes("phone") || name.toLowerCase().includes("whatsapp") || name.toLowerCase().includes("fax")) {
            if (type !== "checkbox") {
                const isForeign = (name === "fatherPhone" && formData.isFatherPhoneForeign) || (name === "motherPhone" && formData.isMotherPhoneForeign);
                let finalValue = value;
                if (isForeign || name === "homePhone" || name.includes("CountryCode")) {
                    // Allow free-form entry for foreign or home phones
                    const filtered = value.replace(/[^0-9+]/g, "");
                    // Enforce 8-digit limit for homeLandline specifically
                    finalValue = name === "homePhone" ? filtered.replace(/\D/g, "").slice(0, 8) : filtered;
                } else {
                    finalValue = formatPhone(value);
                }

                setFormData(prev => {
                    const updates: any = { [name]: finalValue };
                    
                    // Auto-tick N/A logic
                    const naCheckbox = FIELD_TO_NA_CHECKBOX[name];
                    if (naCheckbox) {
                        if (finalValue === "N/A") {
                            updates[naCheckbox] = true;
                            updates[name] = ""; // Keep it empty, don't show "N/A"
                        } else if (finalValue !== "") {
                            updates[naCheckbox] = false;
                        }
                    }

                    // Sync with emergency contact if this phone is currently selected as primary
                    if (name === "fatherPhone" && prev.emergencyContactType === "father" && prev.emergencyContactPhone === prev.fatherPhone) {
                        updates.emergencyContactPhone = updates[name];
                    } else if (name === "motherPhone" && prev.emergencyContactType === "mother" && prev.emergencyContactPhone === prev.motherPhone) {
                        updates.emergencyContactPhone = updates[name];
                    }

                    return { ...prev, ...updates };
                });
                return;
            }
        }

        // 3. Handle Alpha-only fields (Names, Countries, Cities, Relationships)
        const alphaFields = [
            "candidateName", "fatherName", "motherName",
            "emergencyContactName", "emergencyRelationship",
            "birthCountry", "birthProvince", "birthCity",
            "province", "country", "city"
        ];
        if (alphaFields.includes(name)) {
            // Allow letters, spaces, dots, and hyphens for names/locations
            const filteredValue = value.replace(/[^a-zA-Z\s.-]/g, "").toUpperCase();
            setFormData(prev => {
                const updates: any = { [name]: filteredValue };

                // Auto-tick N/A logic
                const naCheckbox = FIELD_TO_NA_CHECKBOX[name];
                if (naCheckbox) {
                    if (filteredValue === "N/A") {
                        updates[naCheckbox] = true;
                        updates[name] = ""; // Keep it empty, don't show "N/A"
                    } else if (filteredValue !== "") {
                        updates[naCheckbox] = false;
                    }
                }

                // Sync Name with emergency contact
                if (name === "fatherName" && prev.emergencyContactType === "father") {
                    updates.emergencyContactName = updates[name];
                } else if (name === "motherName" && prev.emergencyContactType === "mother") {
                    updates.emergencyContactName = updates[name];
                }

                return { ...prev, ...updates };
            });
            return;
        }

        // 4. Handle Numeric-only fields (DOB, Age, Postal Code)
        const numericFields = ["dobDay", "dobMonth", "dobYear", "ageYears", "postalCode"];
        if (numericFields.includes(name)) {
            const filteredValue = value.replace(/\D/g, "");

            // Additional constraints for DOB
            if (name === "dobMonth") {
                if (filteredValue.length > 2) return;
                if (filteredValue !== "" && (parseInt(filteredValue) > 12 || (filteredValue.length === 2 && parseInt(filteredValue) === 0))) return;
            }
            if (name === "dobDay") {
                if (filteredValue.length > 2) return;
                if (filteredValue !== "" && (parseInt(filteredValue) > 31 || (filteredValue.length === 2 && parseInt(filteredValue) === 0))) return;
            }
            if (name === "dobYear" && filteredValue.length > 4) return;

            setFormData(prev => {
                const updates: any = { [name]: filteredValue };
                const naCheckbox = FIELD_TO_NA_CHECKBOX[name];
                if (naCheckbox) {
                    if (filteredValue === "N/A") {
                        updates[naCheckbox] = true;
                        updates[name] = ""; // Keep it empty, don't show "N/A"
                    } else if (filteredValue !== "") {
                        updates[naCheckbox] = false;
                    }
                }
                return { ...prev, ...updates };
            });
            return;
        }

        // 5. Handle N/A Checkboxes
        if (name.startsWith("is") && name.endsWith("NA")) {
            const fieldToUpdate = name
                .replace("is", "")
                .replace("NA", "");
            
            // Format for mapping: isHomePhoneNA -> homePhone, isCandidatePhoneNA -> candidatePhone, etc.
            const lowerField = fieldToUpdate.charAt(0).toLowerCase() + fieldToUpdate.slice(1);
            
            setFormData(prev => ({
                ...prev,
                [name]: checked,
                [lowerField]: checked ? "" : "" // Both cases lead to empty string for N/A fields
            }));
            return;
        }

        // Intercept campusId change to clear admission system/level if no longer offered
        if (name === "campusId") {
            const nextCampusId = value;
            const nextCampus = campuses.find(c => String(c.id) === String(nextCampusId));
            
            setFormData(prev => {
                const updates: any = { campusId: nextCampusId };
                if (prev.admissionLevel && !isClassOffered(prev.admissionLevel, nextCampus?.offered_classes)) {
                    updates.admissionLevel = "";
                    const stillHasSystem = nextCampus?.offered_classes?.some(cc => {
                        const sys = cc.academic_system.toLowerCase().replace(/[^a-z]/g, '');
                        const prevSys = prev.admissionSystem.toLowerCase().replace(/[^a-z]/g, '');
                        return sys === prevSys;
                    });
                    if (!stillHasSystem) {
                        updates.admissionSystem = "";
                    }
                }
                return { ...prev, ...updates };
            });
            return;
        }

        // 6. Default handler for checkboxes, selects, and generic text
        const functionalFields = ["admissionLevel", "admissionSystem", "discipline", "campusId", "gender", "religion"];
        const preserveCase = functionalFields.includes(name) || name.toLowerCase().includes('email');

        setFormData(prev => {
            const updates: any = { [name]: type === 'checkbox' ? checked : (preserveCase ? value : value.toUpperCase()) };
            // Auto-tick N/A logic
            const naCheckbox = FIELD_TO_NA_CHECKBOX[name];
            if (naCheckbox && type !== 'checkbox') {
                const val = updates[name];
                if (val === "N/A") {
                    updates[naCheckbox] = true;
                    updates[name] = ""; // Keep it empty, don't show "N/A"
                } else if (val !== "") {
                    updates[naCheckbox] = false;
                }
            }

            return { ...prev, ...updates };
        });
    };

    const fetchGuardianData = async (type: "father" | "mother", cnic: string) => {
        if (!cnic || (cnic.length < 15 && !cnic.includes('-'))) return;
        if (fetchingCnic) return; // Prevent concurrent fetches

        setFetchingCnic(type);
        try {
            const response = await api.get(`/v1/admissions/guardians/by-cnic/${cnic}`);
            if (response.data?.success && response.data.data) {
                const guardian = response.data.data;
                const family = guardian.family;
                if (family?.id) setSiblingFamilyId(family.id);
                
                setFormData(prev => {
                    const updates: any = {};

                    // 1. Populate searched guardian (Father or Mother)
                    if (type === "father") {
                        updates.fatherName = guardian.full_name || prev.fatherName;
                        updates.fatherPhone = isNA(guardian.primary_phone) ? "" : stripPhonePrefix(guardian.primary_phone || prev.fatherPhone);
                        updates.isFatherPhoneNA = isNA(guardian.primary_phone);
                        updates.fatherEmail = isNA(guardian.email_address) ? "" : (guardian.email_address || prev.fatherEmail);
                        updates.isFatherEmailNA = isNA(guardian.email_address);
                        updates.fatherFax = isNA(guardian.fax_number) ? "" : (guardian.fax_number || prev.fatherFax);
                        updates.isFatherFaxNA = isNA(guardian.fax_number);
                        updates.fatherWhatsapp = isNA(guardian.whatsapp_number) ? "" : stripPhonePrefix(guardian.whatsapp_number || prev.fatherWhatsapp);
                        updates.fatherPhotoUrl = guardian.photo_url || prev.fatherPhotoUrl;
                        updates.fatherAdditionalPhones = (guardian.additional_phones || []).map((p: any) => 
                            typeof p === 'object' ? { id: Math.random().toString(), ...p } : { id: Math.random().toString(), label: 'Other', number: p }
                        );
                    } else {
                        updates.motherName = guardian.full_name || prev.motherName;
                        updates.motherPhone = isNA(guardian.primary_phone) ? "" : stripPhonePrefix(guardian.primary_phone || prev.motherPhone);
                        updates.isMotherPhoneNA = isNA(guardian.primary_phone);
                        updates.motherEmail = isNA(guardian.email_address) ? "" : (guardian.email_address || prev.motherEmail);
                        updates.isMotherEmailNA = isNA(guardian.email_address);
                        updates.motherFax = isNA(guardian.fax_number) ? "" : (guardian.fax_number || prev.motherFax);
                        updates.isMotherFaxNA = isNA(guardian.fax_number);
                        updates.motherWhatsapp = isNA(guardian.whatsapp_number) ? "" : stripPhonePrefix(guardian.whatsapp_number || prev.motherWhatsapp);
                        updates.motherPhotoUrl = guardian.photo_url || prev.motherPhotoUrl;
                        updates.motherAdditionalPhones = (guardian.additional_phones || []).map((p: any) => 
                            typeof p === 'object' ? { id: Math.random().toString(), ...p } : { id: Math.random().toString(), label: 'Other', number: p }
                        );
                    }

                    // 2. If a family exists, populate Address and other family fields
                    // Note: We no longer auto-populate the spouse (Mother/Father) automatically 
                    // to ensure manual CNIC verification for cases like second marriages.
                    // EXCEPT: when searching Father CNIC, if a matching Mother record is found in family.other_guardians.Mother, we autofill it as requested.
                    if (family) {
                        if (type === "father" && family.other_guardians?.Mother) {
                            const mother = family.other_guardians.Mother;
                            updates.motherCnic = mother.cnic || prev.motherCnic;
                            updates.motherName = mother.full_name || prev.motherName;
                            updates.motherPhone = isNA(mother.primary_phone) ? "" : stripPhonePrefix(mother.primary_phone || prev.motherPhone);
                            updates.isMotherPhoneNA = isNA(mother.primary_phone);
                            updates.motherEmail = isNA(mother.email_address) ? "" : (mother.email_address || prev.motherEmail);
                            updates.isMotherEmailNA = isNA(mother.email_address);
                            updates.motherFax = isNA(mother.fax_number) ? "" : (mother.fax_number || prev.motherFax);
                            updates.isMotherFaxNA = isNA(mother.fax_number);
                            updates.motherWhatsapp = isNA(mother.whatsapp_number) ? "" : stripPhonePrefix(mother.whatsapp_number || prev.motherWhatsapp);
                            updates.motherPhotoUrl = mother.photo_url || prev.motherPhotoUrl;
                            updates.motherAdditionalPhones = (mother.additional_phones || []).map((p: any) => 
                                typeof p === 'object' ? { id: Math.random().toString(), ...p } : { id: Math.random().toString(), label: 'Other', number: p }
                            );
                        }

                        // Address Population
                        // Merge address inputs robustly:
                        // First, extract what we can from the guardian's direct fields.
                        const gHouse = guardian.house_appt_number || guardian.house_appt_name || "";
                        const gArea = guardian.area_block || "";
                        const gCity = guardian.city || "";
                        const gProvince = guardian.province || "";
                        const gCountry = guardian.country || "";
                        const gPostal = guardian.postal_code || "";

                        // Second, split family primary address if available
                        let fHouse = "", fArea = "", fCity = "", fProvince = "", fCountry = "", fPostal = "";
                        if (family?.primary_address) {
                            const parts = family.primary_address.split(',').map((s: string) => s.trim());
                            if (parts.length > 0) fHouse = parts[0];
                            if (parts.length > 1) fArea = parts[1];
                            if (parts.length > 2) fCity = parts[2];
                            if (parts.length > 3) fProvince = parts[3];
                            if (parts.length > 4) fCountry = parts[4];
                            if (parts.length > 5) fPostal = parts[5];
                        }

                        // Combine, preferring guardian specific, then family fallback, then current/default values
                        updates.houseNo = gHouse || fHouse || prev.houseNo || "";
                        updates.areaBlock = gArea || fArea || prev.areaBlock || "";
                        updates.city = gCity || fCity || prev.city || "KARACHI";
                        updates.province = gProvince || fProvince || prev.province || "SINDH";
                        updates.country = gCountry || fCountry || prev.country || "PAKISTAN";
                        
                        const finalPostal = gPostal || fPostal || prev.postalCode || "";
                        updates.postalCode = isNA(finalPostal) ? "" : finalPostal;
                        updates.isPostalCodeNA = isNA(finalPostal) || !finalPostal;

                        if (family?.home_phone) {
                            const hp = family.home_phone.trim();
                            if (isNA(hp) || hp === "021-N/A" || hp === "N/A") {
                                updates.homePhone = "";
                                updates.isHomePhoneNA = true;
                            } else if (hp.includes("-")) {
                                const [code, ...rest] = hp.split("-");
                                updates.homePhoneCountryCode = code;
                                updates.homePhone = rest.join("-");
                                updates.isHomePhoneNA = false;
                            } else {
                                updates.homePhone = stripPhonePrefix(hp);
                                updates.isHomePhoneNA = false;
                            }
                        }
                    }

                    return { ...prev, ...updates };
                });
            }
        } catch (error) {
            console.log(`No existing guardian found for CNIC. Proceeding normally.`);
        } finally {
            setFetchingCnic(null);
        }
    };

    const addPreviousSchool = () => {
        setFormData(prev => ({
            ...prev,
            previousSchools: [...prev.previousSchools, { id: Date.now(), name: "", location: "", classStudiedFrom: "", classStudiedTo: "", reasonForLeaving: "" }]
        }));
    };

    const handleSchoolChange = (id: number, field: string, value: string) => {
        setFormData(prev => ({
            ...prev,
            previousSchools: prev.previousSchools.map(school =>
                school.id === id ? { ...school, [field]: value } : school
            )
        }));
    };

    const handleALevelSubjectToggle = (group: 'A' | 'B', subjectCode: string) => {
        const field = group === 'A' ? 'preferredALevelSubjectsGroupA' : 'preferredALevelSubjectsGroupB';
        setFormData(prev => {
            const current = (prev as any)[field] || [];
            if (current.includes(subjectCode)) {
                return { ...prev, [field]: current.filter((c: string) => c !== subjectCode) };
            } else {
                return { ...prev, [field]: [...current, subjectCode] };
            }
        });
    };

    const handleOLevelResultChange = (grade: string, value: string) => {
        setFormData(prev => ({
            ...prev,
            oLevelResultCounts: {
                ...prev.oLevelResultCounts,
                [grade]: value.replace(/\D/g, "")
            }
        }));
    };

    const handleOLevelSubjectChange = (id: number, field: string, value: string) => {
        const sanitized = (field === 'mockGrade' || field === 'caieGrade')
            ? value.replace(/[0-9]/g, "").toUpperCase()
            : value.toUpperCase();
        setFormData(prev => ({
            ...prev,
            oLevelSubjectsDetails: prev.oLevelSubjectsDetails.map(s =>
                s.id === id ? { ...s, [field]: sanitized } : s
            )
        }));
    };

    const addOLevelSubject = () => {
        setFormData(prev => ({
            ...prev,
            oLevelSubjectsDetails: [...prev.oLevelSubjectsDetails, { id: Date.now(), subject: "", subjectCode: "", mockGrade: "", caieGrade: "" }]
        }));
    };

    const removeOLevelSubject = (id: number) => {
        setFormData(prev => ({
            ...prev,
            oLevelSubjectsDetails: prev.oLevelSubjectsDetails.filter(s => s.id !== id)
        }));
    };

    const handleMockResultChange = (grade: string, value: string) => {
        setFormData(prev => ({
            ...prev,
            mockResultCounts: {
                ...prev.mockResultCounts,
                [grade]: value.replace(/\D/g, "")
            }
        }));
    };

    const handleMockSubjectChange = (id: number, field: string, value: string) => {
        const sanitized = (field === 'mockGrade' || field === 'caieGrade')
            ? value.replace(/[0-9]/g, "").toUpperCase()
            : value.toUpperCase();
        setFormData(prev => ({
            ...prev,
            mockSubjectsDetails: prev.mockSubjectsDetails.map(s =>
                s.id === id ? { ...s, [field]: sanitized } : s
            )
        }));
    };

    const addMockSubject = () => {
        setFormData(prev => ({
            ...prev,
            mockSubjectsDetails: [...prev.mockSubjectsDetails, { id: Date.now(), subject: "", subjectCode: "", mockGrade: "" }]
        }));
    };

    const removeMockSubject = (id: number) => {
        setFormData(prev => ({
            ...prev,
            mockSubjectsDetails: prev.mockSubjectsDetails.filter(s => s.id !== id)
        }));
    };

    const handleO2ResultChange = (grade: string, value: string) => {
        setFormData(prev => ({
            ...prev,
            o2ResultCounts: {
                ...prev.o2ResultCounts,
                [grade]: value.replace(/\D/g, "")
            }
        }));
    };

    const handleO2SubjectChange = (id: number, field: string, value: string) => {
        const sanitized = (field === 'mockGrade' || field === 'caieGrade')
            ? value.replace(/[0-9]/g, "").toUpperCase()
            : value.toUpperCase();
        setFormData(prev => ({
            ...prev,
            o2SubjectsDetails: prev.o2SubjectsDetails.map(s =>
                s.id === id ? { ...s, [field]: sanitized } : s
            )
        }));
    };

    const addO2Subject = () => {
        setFormData(prev => ({
            ...prev,
            o2SubjectsDetails: [...prev.o2SubjectsDetails, { id: Date.now(), subject: "", subjectCode: "", mockGrade: "" }]
        }));
    };

    const removeO2Subject = (id: number) => {
        setFormData(prev => ({
            ...prev,
            o2SubjectsDetails: prev.o2SubjectsDetails.filter(s => s.id !== id)
        }));
    };

    const removePreviousSchool = (id: number) => {
        if (formData.previousSchools.length > 1) {
            setFormData(prev => ({
                ...prev,
                previousSchools: prev.previousSchools.filter(school => school.id !== id)
            }));
        }
    };

    const addFlag = () => {
        setFormData(prev => ({
            ...prev,
            flags: [...prev.flags, { id: Date.now().toString(), reminderDate: "", description: "" }]
        }));
    };

    const removeFlag = (id: string) => {
        setFormData(prev => ({
            ...prev,
            flags: prev.flags.filter(f => f.id !== id)
        }));
    };

    const handleFlagChange = (id: string, field: string, value: string) => {
        setFormData(prev => ({
            ...prev,
            flags: prev.flags.map(f => f.id === id ? { ...f, [field]: value } : f)
        }));
    };

    const handleEmergencyTypeChange = (type: string) => {
        setFormData(prev => {
            const updates: any = { emergencyContactType: type };
            
            if (type === 'father') {
                updates.emergencyContactName = prev.fatherName;
                updates.emergencyContactPhone = prev.fatherPhone;
                updates.emergencyRelationship = 'FATHER';
                updates.isEmergencyContactNameNA = !prev.fatherName && !prev.fatherPhone;
            } else if (type === 'mother') {
                updates.emergencyContactName = prev.motherName;
                updates.emergencyContactPhone = prev.motherPhone;
                updates.emergencyRelationship = 'MOTHER';
                updates.isEmergencyContactNameNA = !prev.motherName && !prev.motherPhone;
            } else if (type === 'other') {
                updates.emergencyContactName = "";
                updates.emergencyContactPhone = "";
                updates.emergencyRelationship = "";
                updates.isEmergencyContactNameNA = false;
            }
            
            return { ...prev, ...updates };
        });
    };

    const addAdditionalPhone = (type: 'father' | 'mother' | 'emergency') => {
        const field = type === 'father' ? 'fatherAdditionalPhones' : type === 'mother' ? 'motherAdditionalPhones' : 'emergencyAdditionalPhones';
        const current = (formData as any)[field] || [];
        if (current.length >= 10) return;
        setFormData(prev => ({
            ...prev,
            [field]: [...current, { id: Date.now().toString(), label: "SECONDARY", number: "" }]
        }));
    };

    const removeAdditionalPhone = (type: 'father' | 'mother' | 'emergency', id: string) => {
        const field = type === 'father' ? 'fatherAdditionalPhones' : type === 'mother' ? 'motherAdditionalPhones' : 'emergencyAdditionalPhones';
        setFormData(prev => ({
            ...prev,
            [field]: ((prev as any)[field] || []).filter((p: any) => p.id !== id)
        }));
    };

    const handleAdditionalPhoneChange = (type: 'father' | 'mother' | 'emergency', id: string, key: 'label' | 'number', value: string) => {
        const field = type === 'father' ? 'fatherAdditionalPhones' : type === 'mother' ? 'motherAdditionalPhones' : 'emergencyAdditionalPhones';
        setFormData(prev => {
            const currentPhones = (prev as any)[field] || [];
            const newPhones = currentPhones.map((p: any) => {
                if (p.id !== id) return p;
                if (key === 'number') {
                    // Extract only digits, limit to 10
                    return { ...p, [key]: value.replace(/\D/g, "").slice(0, 10) };
                }
                return { ...p, [key]: value.toUpperCase() };
            });

            const updates: any = { [field]: newPhones };

            // If this is the current emergency phone, update it
            if (prev.emergencyContactType === type) {
                const updatedPhone = newPhones.find((p: any) => p.id === id);
                if (updatedPhone && prev.emergencyContactPhone === (currentPhones.find((p: any) => p.id === id)?.number)) {
                    updates.emergencyContactPhone = updatedPhone.number;
                }
            }

            return { ...prev, ...updates };
        });
    };


    const [isSubmitting, setIsSubmitting] = useState(false);
    const [submitError, setSubmitError] = useState<string | null>(null);
    const [submitSuccess, setSubmitSuccess] = useState<StudentListItem | null>(null);
    const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);

    // TAFSD-537: optional documents, filed into the student vault after the save.
    const [docSlots, setDocSlots] = useState<DocSlots>({});
    const [docFiling, setDocFiling] = useState<FilingState | null>(null);
    // A third person as emergency contact is saved as a guardian, so their documents can be filed too.
    const showDocGuardian =
        formData.emergencyContactType === "other" && !!formData.emergencyContactName.trim() && !formData.isEmergencyContactNameNA;

    // Set when the form was prefilled from a pending Quick Admission record.
    // Submitting then completes that record in place instead of allocating a new CC.
    const [prefillCc, setPrefillCc] = useState<number | null>(null);
    const [isPrefilling, setIsPrefilling] = useState(false);
    // TAFSD-753: the passed admission test this registration comes from, or why there is none.
    const [linkedTest, setLinkedTest] = useState<LinkedTest | null>(null);
    const [testSkip, setTestSkip] = useState<{ code: TestSkipCode; note: string } | null>(null);
    const [gateOpen, setGateOpen] = useState(false);

    // Legacy student: staff enter the original CC + GR from paper records.
    const [isLegacyMode, setIsLegacyMode] = useState(false);
    const [legacyCc, setLegacyCc] = useState("");
    const [legacyGr, setLegacyGr] = useState("");

    // Delete-in-place option for a pending Quick Admission record being completed here.
    const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
    const [isDemoOpen, setIsDemoOpen] = useState(false);
    const [deleteConfirmText, setDeleteConfirmText] = useState("");
    const [isDeletingRecord, setIsDeletingRecord] = useState(false);

    const handleDeleteQuickAdmission = async () => {
        if (!prefillCc || deleteConfirmText !== String(prefillCc)) return;
        setIsDeletingRecord(true);
        try {
            await api.delete(`/v1/staff-editing/students/${prefillCc}/hard-delete`);
            toast.success(`Quick Admission C.C. # ${prefillCc} permanently deleted.`);
            handleReset();
            router.push("/identity/students");
        } catch (error: any) {
            toast.error(error?.response?.data?.message || "Failed to delete this record.");
        } finally {
            setIsDeletingRecord(false);
            setIsDeleteModalOpen(false);
            setDeleteConfirmText("");
        }
    };

    const handleReset = () => {
        // Deep clone the initial state to ensure a clean slate
        setFormData(JSON.parse(JSON.stringify(INITIAL_FORM_DATA)));
        academicYearChosenRef.current = false;
        setAcademicYear(getCurrentAcademicYearForSystem(null));
        setCurrentStep(1);
        setSubmitSuccess(null);
        setSubmitError(null);
        setIsProfileModalOpen(false);
        setPrefillCc(null);
        setLinkedTest(null);
        setTestSkip(null);
        setIsLegacyMode(false);
        setLegacyCc("");
        setLegacyGr("");
        setDocSlots({});
        setDocFiling(null);
        setSiblingFamilyId(null);
    };

    // Map academic_system labels ("Cambridge", "A-Level", "Secondary", etc.) to the
    // lowercase tokens this form uses for its admissionSystem field.
    const mapAcademicSystemToToken = (system?: string | null): "" | "cambridge" | "secondary" | "alevel" => {
        const normalized = (system || "").toLowerCase().replace(/[^a-z]/g, "");
        if (normalized.includes("cambridge")) return "cambridge";
        if (normalized.includes("alevel")) return "alevel";
        if (normalized.includes("secondary")) return "secondary";
        return "";
    };

    const parseLegacyCc = () => {
        const trimmed = legacyCc.trim();
        if (!/^\d+$/.test(trimmed)) return null;
        const n = Number(trimmed);
        return Number.isInteger(n) && n >= 1 && n <= 2147483647 ? n : null;
    };

    const isLegacyCcGrValid = () => parseLegacyCc() != null && !!legacyGr.trim();

    const enterLegacyMode = () => {
        if (linkedTest) {
            setLinkedTest(null);
            toast("Admission test unlinked — a legacy student is not registered from a test.");
        }
        if (prefillCc) {
            setPrefillCc(null);
            toast("Quick Admission prefill cleared — legacy students use a paper-record C.C. #.");
        }
        setIsLegacyMode(true);
    };

    const enterNewAdmissionMode = () => {
        setIsLegacyMode(false);
    };

    /**
     * Student G.R. prefix only — not campuses.campus_prefix (employee codes e.g. GEJ).
     * TAFSD-672: asked of the backend for the selected campus, class and system, so a
     * configured series (K-1-, a sub-campus's K-2-…) applies; '' while it loads.
     */
    const grSeriesClassId = resolveClassIdFromGrade(classes, formData.admissionLevel) || null;
    const grSeriesSystem = formData.admissionSystem === 'cambridge' ? 'Cambridge'
        : formData.admissionSystem === 'alevel' ? 'A-Level'
        : formData.admissionSystem === 'secondary' ? 'Secondary'
        : null;
    const { prefix: currentCampusPrefix } = useGrSeries(
        formData.campusId ? Number(formData.campusId) : null,
        grSeriesClassId,
        grSeriesSystem,
    );

    // Fetch a pending Quick Admission by CC and prefill the form with it.
    const prefillFromQuickAdmission = useCallback(async (cc: number) => {
        setIsLegacyMode(false);
        setIsPrefilling(true);
        try {
            const { data } = await api.get<{ data: any }>(`/v1/admissions/by-cc/${cc}`);
            const student = data?.data;
            if (!student) {
                toast.error("No admission data returned for this record.");
                return;
            }

            const admission = Array.isArray(student.student_admissions) ? student.student_admissions[0] : null;
            const fatherRel = Array.isArray(student.student_guardians)
                ? student.student_guardians.find((g: any) => g.relationship === "Father")
                : null;
            const motherRel = Array.isArray(student.student_guardians)
                ? student.student_guardians.find((g: any) => g.relationship === "Mother")
                : null;
            const otherGuardianRel = Array.isArray(student.student_guardians)
                ? student.student_guardians.find((g: any) => g.relationship !== "Father" && g.relationship !== "Mother")
                : null;

            const father = fatherRel?.guardians;
            const mother = motherRel?.guardians;
            const otherGuardian = otherGuardianRel?.guardians;

            const dob = student.dob ? new Date(student.dob) : null;

            // Keep the session the Quick Admission was saved with.
            const savedYear = typeof student.academic_year === "string" ? student.academic_year.trim() : "";
            if (/^\d{4}-\d{4}$/.test(savedYear)) {
                academicYearChosenRef.current = true;
                setAcademicYear(savedYear);
            }

            setFormData((prev) => ({
                ...prev,
                campusId: student.campus_id != null ? String(student.campus_id) : prev.campusId,
                candidateName: student.full_name ?? prev.candidateName,
                gender: student.gender ?? prev.gender,
                dobDay: dob ? String(dob.getDate()).padStart(2, "0") : prev.dobDay,
                dobMonth: dob ? String(dob.getMonth() + 1).padStart(2, "0") : prev.dobMonth,
                dobYear: dob ? String(dob.getFullYear()) : prev.dobYear,

                admissionSystem: mapAcademicSystemToToken(admission?.academic_system) || prev.admissionSystem,
                admissionLevel: admission?.requested_grade ?? prev.admissionLevel,

                fatherName: father?.full_name ?? prev.fatherName,
                fatherCnic: father?.cnic ?? prev.fatherCnic,
                fatherPhone: father?.primary_phone ?? prev.fatherPhone,
                fatherEmail: father?.email_address ?? prev.fatherEmail,

                motherName: mother?.full_name ?? prev.motherName,
                motherCnic: mother?.cnic ?? prev.motherCnic,
                motherPhone: mother?.primary_phone ?? prev.motherPhone,
                motherEmail: mother?.email_address ?? prev.motherEmail,

                // A single free-text address was captured at Quick Admission time — drop it
                // into House/Address so the admin can review and split it out if needed.
                houseNo: student.address ?? prev.houseNo,

                // If a third guardian (relation "Guardian") was captured, surface them as
                // the emergency contact so their details aren't silently dropped.
                ...(otherGuardian
                    ? {
                        emergencyContactType: "other",
                        emergencyContactName: otherGuardian.full_name ?? prev.emergencyContactName,
                        emergencyRelationship: otherGuardianRel?.relationship ?? prev.emergencyRelationship,
                    }
                    : {}),
            }));

            setPrefillCc(cc);
            toast.success(`Prefilled from Quick Admission C.C. # ${cc}. Review and complete the remaining fields.`);
        } catch (error: any) {
            const status = error?.response?.status;
            toast.error(status === 404 ? "No quick admission found for this record." : "Failed to fetch quick admission details.");
        } finally {
            setIsPrefilling(false);
        }
    }, []);

    // Auto-prefill when arriving with ?cc= (e.g. from the directory's Quick Admission cards).
    useEffect(() => {
        const cc = searchParams.get("cc");
        if (cc && !isNaN(Number(cc))) {
            prefillFromQuickAdmission(Number(cc));
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [searchParams]);

    // TAFSD-753: arriving with ?application= from a passed admission test.
    const prefillFromAdmissionTest = useCallback(async (id: number) => {
        setIsLegacyMode(false);
        setIsPrefilling(true);
        try {
            const p = await admissionTestsService.registrationPrefill(id);
            const grade = gradeForClassCode(p.offered_class.code);
            const [y, m, d] = (p.dob ?? "").split("-");
            if (/^\d{4}-\d{4}$/.test(p.session)) {
                academicYearChosenRef.current = true;
                setAcademicYear(p.session);
            }
            setFormData((prev) => ({
                ...prev,
                campusId: String(p.campus_id),
                candidateName: p.full_name,
                gender: p.gender ?? prev.gender,
                dobDay: d ?? prev.dobDay,
                dobMonth: m ?? prev.dobMonth,
                dobYear: y ?? prev.dobYear,
                admissionSystem: grade?.system ?? prev.admissionSystem,
                admissionLevel: grade?.name ?? p.offered_class.code,
                ...(p.discipline ? { discipline: p.discipline, isDisciplineNA: false } : {}),
                fatherName: p.parent_name ?? prev.fatherName,
                fatherPhone: phoneForForm(p.parent_phone) ?? prev.fatherPhone,
            }));
            setLinkedTest({ id: p.id, app_no: p.app_no, full_name: p.full_name, offered_class: p.offered_class.code, photo_url: p.photo_url });
            setTestSkip(null);
            toast.success(`Prefilled from admission test ${p.app_no}. The parent is filled in as the father: move them if that's wrong.`);
        } catch (err) {
            toast.error(admissionErrMsg(err, "Couldn't load the admission test"));
        } finally {
            setIsPrefilling(false);
        }
    }, []);

    useEffect(() => {
        const id = Number(searchParams.get("application"));
        if (Number.isInteger(id) && id > 0) {
            prefillFromAdmissionTest(id);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [searchParams]);

    const isStep1Valid = () => {
        const cnicRegex = /^\d{5}-\d{7}-\d{1}$/;
        
        const isCandidateCnicValid = !formData.candidateCnic || 
                                 formData.isCandidateCnicForeign || 
                                 cnicRegex.test(formData.candidateCnic);

        const isFatherCnicValid = !formData.fatherCnic || 
                                 formData.isFatherCnicForeign || 
                                 cnicRegex.test(formData.fatherCnic);
                                 
        const isMotherCnicValid = !formData.motherCnic || 
                                 formData.isMotherCnicForeign || 
                                 cnicRegex.test(formData.motherCnic);

        return (
            formData.campusId &&
            formData.candidateName.trim() &&
            isCandidateCnicValid &&
            isFatherCnicValid &&
            isMotherCnicValid &&
            formData.dobDay && formData.dobMonth && formData.dobYear &&
            formData.admissionSystem &&
            formData.admissionLevel &&
            (!isLegacyMode || isLegacyCcGrValid())
        );
    };

    const handleNext = () => {
        if (currentStep === 1) {
            if (!formData.campusId) {
                setSubmitError("Please select a Campus from the sidebar before proceeding.");
                return;
            }

            if (isLegacyMode && !isLegacyCcGrValid()) {
                setSubmitError("Enter the student's original C.C. # and G.R. # in Office Records.");
                return;
            }

            if (!isStep1Valid()) {
                setSubmitError("Please fill in all required fields (Names, CNICs, DOB) correctly before proceeding.");
                return;
            }
        }
        setSubmitError(null);
        setCurrentStep(prev => Math.min(prev + 1, 3));
    };

    const handlePrev = () => {
        setSubmitError(null);
        setCurrentStep(prev => Math.max(prev - 1, 1));
    };
    const isFirstStep = currentStep === 1;
    const isLastStep = currentStep === 3;

    const handleSubmit = async (gate?: GateChoice) => {
        // Validation: Required fields check
        if (!formData.campusId) {
            setSubmitError("Please select a Campus before submitting.");
            return;
        }

        if (isLegacyMode) {
            if (parseLegacyCc() == null) {
                const num = Number(legacyCc.trim());
                if (num > 2147483647) {
                    setSubmitError("Legacy student C.C. # cannot exceed 2,147,483,647.");
                } else {
                    setSubmitError("Legacy student C.C. # must be a positive whole number.");
                }
                return;
            }
            if (!legacyGr.trim()) {
                setSubmitError("Legacy student G.R. # is required.");
                return;
            }
        }



        // Validation: Home Landline must be exactly 8 digits if provided
        if (formData.homePhone && !formData.isHomePhoneNA && formData.homePhone.length !== 8) {
            setSubmitError("Home Landline must be exactly 8 digits.");
            setIsSubmitting(false);
            return;
        }

        // Validation: Additional numbers must be exactly 10 digits
        const allAdditionalPhones = [
            ...formData.fatherAdditionalPhones,
            ...formData.motherAdditionalPhones,
            ...(formData.emergencyAdditionalPhones || [])
        ];
        for (const p of allAdditionalPhones) {
            if (p.number && p.number.length !== 10) {
                setSubmitError(`Additional Number "${p.label}" must be exactly 10 digits.`);
                setIsSubmitting(false);
                return;
            }
        }

        // Validation: DOB Month must be valid
        if (formData.dobMonth && (parseInt(formData.dobMonth) < 1 || parseInt(formData.dobMonth) > 12)) {
            setSubmitError("Date of Birth (Month) must be between 1 and 12.");
            setIsSubmitting(false);
            return;
        }

        // TAFSD-753: a new child needs a passed admission test, or a reason for none.
        // Never blocks: the gate asks, and every reason is accepted.
        const testLink: LinkedTest | null =
            gate?.kind === "link"
                ? { id: gate.child.id, app_no: gate.child.app_no, full_name: gate.child.full_name, offered_class: gate.child.offered_class, photo_url: null }
                : linkedTest;
        const skipChoice = gate?.kind === "skip" ? { code: gate.code, note: gate.note } : testSkip;
        if (!isLegacyMode && !testLink && !skipChoice) {
            setGateOpen(true);
            return;
        }
        if (gate) {
            setGateOpen(false);
            if (gate.kind === "link") setLinkedTest(testLink);
            else setTestSkip(skipChoice);
        }

        setIsSubmitting(true);
        setSubmitError(null);
        setSubmitSuccess(null);

        // Helper to convert "N/A" to null
        const sanitizeValue = (val: any) => isNA(val) || val === "" ? null : val;

        // Build ISO date string from day/month/year fields
        const dob = formData.dobYear && formData.dobMonth && formData.dobDay
            ? `${formData.dobYear}-${String(formData.dobMonth).padStart(2, '0')}-${String(formData.dobDay).padStart(2, '0')}`
            : '';

        // Student Name
        const fullName = formData.candidateName.trim();

        const fatherFullName = formData.fatherName.trim() || 'N/A';

        // Mother full_name
        const motherFullName = formData.motherName.trim() || 'N/A';

        // Map admissionSystem to enum
        const academicSystem = formData.admissionSystem === 'cambridge' ? 'Cambridge' : 
                              formData.admissionSystem === 'alevel' ? 'A-Level' : 'Secondary';

        const payload = {
            ...(prefillCc && !isLegacyMode ? { existing_cc: prefillCc } : {}),
            ...(isLegacyMode ? { legacy_cc: parseLegacyCc(), gr_number: legacyGr.trim() } : {}),
            ...(!isLegacyMode && testLink
                ? { admission_application_id: testLink.id }
                : !isLegacyMode && skipChoice
                  ? { test_skip_reason: skipChoice.code, ...(skipChoice.code === "OTHER" ? { test_skip_note: skipChoice.note } : {}) }
                  : {}),
            full_name: fullName,
            cnic: sanitizeValue(formData.candidateCnic),
            dob,
            gender: formData.gender || 'Male',
            nationality: formData.nationalityPakistani ? 'Pakistani' : formData.nationalityOther || 'Pakistani',
            religion: sanitizeValue(formData.religion),
            country: sanitizeValue(formData.birthCountry),
            province: sanitizeValue(formData.birthProvince),
            city: sanitizeValue(formData.birthCity),
            identification_marks: sanitizeValue(formData.identificationMarks),
            primary_phone: sanitizeValue(formData.candidatePhone),
            email: sanitizeValue(formData.candidateEmail),
            father: {
                full_name: fatherFullName === 'N/A' ? null : fatherFullName,
                cnic: sanitizeValue(formData.fatherCnic),
                primary_phone_country_code: formData.fatherPrimaryPhoneCountryCode || "+92",
                primary_phone: sanitizeValue(formData.fatherPhone),
                email_address: sanitizeValue(formData.fatherEmail),
                house_appt_name: sanitizeValue(formData.houseNo),
                area_block: sanitizeValue(formData.areaBlock),
                city: sanitizeValue(formData.city),
                province: sanitizeValue(formData.province),
                country: sanitizeValue(formData.country),
                postal_code: sanitizeValue(formData.postalCode),
                fax_number: sanitizeValue(formData.fatherFax),
                whatsapp_number: formData.isFatherWhatsapp ? formData.fatherPhone : sanitizeValue(formData.fatherWhatsapp),
                additional_phones: (formData.fatherAdditionalPhones || [])
                    .filter(p => p.number.trim())
                    .map(p => {
                        let label = p.label || "";
                        if (formData.emergencyContactType === 'father' && p.number === formData.emergencyContactPhone) {
                            if (!label.toUpperCase().includes("EMERGENCY")) {
                                label = label ? `${label} (EMERGENCY)` : "EMERGENCY";
                            }
                        }
                        return { label, number: p.number };
                    }),
            },
            mother: {
                full_name: motherFullName === 'N/A' ? null : motherFullName,
                cnic: sanitizeValue(formData.motherCnic),
                primary_phone_country_code: formData.motherPrimaryPhoneCountryCode || "+92",
                primary_phone: sanitizeValue(formData.motherPhone),
                email_address: sanitizeValue(formData.motherEmail),
                fax_number: sanitizeValue(formData.motherFax),
                whatsapp_number: formData.isMotherWhatsapp ? formData.motherPhone : sanitizeValue(formData.motherWhatsapp),
                additional_phones: (formData.motherAdditionalPhones || [])
                    .filter(p => p.number.trim())
                    .map(p => {
                        let label = p.label || "";
                        if (formData.emergencyContactType === 'mother' && p.number === formData.emergencyContactPhone) {
                            if (!label.toUpperCase().includes("EMERGENCY")) {
                                label = label ? `${label} (EMERGENCY)` : "EMERGENCY";
                            }
                        }
                        return { label, number: p.number };
                    }),
            },
            home_phone: (formData.isHomePhoneNA || !formData.homePhone) ? null : `${formData.homePhoneCountryCode}-${formData.homePhone}`,
            emergency_contact: formData.emergencyContactName
                ? {
                    full_name: sanitizeValue(formData.emergencyContactName),
                    primary_phone_country_code: formData.emergencyPrimaryPhoneCountryCode || "+92",
                    primary_phone: sanitizeValue(formData.emergencyContactPhone) || '0000-0000000',
                    relationship: sanitizeValue(formData.emergencyRelationship) || 'Guardian',
                    role: formData.emergencyContactType,
                    additional_phones: formData.emergencyContactType === 'other' 
                        ? (formData.emergencyAdditionalPhones || [])
                            .filter(p => p.number.trim())
                            .map(p => ({ label: p.label, number: p.number }))
                        : undefined,
                }
                : undefined,
            admission: {
                academic_system: academicSystem.charAt(0).toUpperCase() + academicSystem.slice(1),
                requested_grade: GRADE_NAME_TO_CODE[formData.admissionLevel] || formData.admissionLevel || 'N/A',
                academic_year: academicYear,
                discipline: formData.isDisciplineNA ? null : sanitizeValue(formData.discipline),
                campus_id: formData.campusId ? parseInt(formData.campusId) : undefined,
            },
            alevel_details: academicSystem === 'A-Level' ? {
                preferred_subjects_group_a: formData.preferredALevelSubjectsGroupA,
                preferred_subjects_group_b: formData.preferredALevelSubjectsGroupB,
                olevel_result_counts: formData.oLevelResultCounts,
                olevel_subjects_details: formData.oLevelSubjectsDetails.map(({ id, ...rest }) => rest),
                mock_result_counts: formData.admissionLevel === 'AS Level' ? formData.mockResultCounts : formData.oLevelResultCounts,
                mock_subjects_details: formData.admissionLevel === 'AS Level' ? formData.mockSubjectsDetails.map(({ id, ...rest }) => rest) : undefined,
                o2_result_counts: formData.admissionLevel === 'AS Level' ? formData.o2ResultCounts : undefined,
                o2_subjects_details: formData.admissionLevel === 'AS Level' ? formData.o2SubjectsDetails.map(({ id, ...rest }) => rest) : undefined,
            } : undefined,
            flags: formData.flags
                .filter(f => f.description.trim())
                .map(f => ({
                    description: f.description,
                    reminder_date: f.reminderDate || undefined
                })),
            previous_schools: formData.previousSchools
                .filter(s => s.name.trim())
                .map(s => ({
                    school_name: s.name,
                    location: s.location || undefined,
                    class_studied_from: s.classStudiedFrom || undefined,
                    class_studied_to: s.classStudiedTo || undefined,
                    reason_for_leaving: s.reasonForLeaving || undefined,
                })),
        };

        try {
            const { data } = await api.post<any>(
                '/v1/admissions/register',
                payload
            );
            
            const rawStudent = data.data;

            // -- NEW: UPLOAD STAGED PHOTOS (SEQUENTIAL TO PREVENT DB OVERLOAD) --
            try {
                // 1. Candidate Photo
                if (formData.photographFile) {
                    const candForm = new FormData();
                    candForm.append("file", formData.photographFile);
                    await api.post(`/v1/media/student/${rawStudent.cc}/photo/standard`, candForm, {
                        headers: { "Content-Type": "multipart/form-data" }
                    });
                }

                // Identify Father & Mother from the response
                const fatherId = rawStudent.student_guardians?.find((sg: any) => sg.relationship === 'Father')?.guardians?.id;
                const motherId = rawStudent.student_guardians?.find((sg: any) => sg.relationship === 'Mother')?.guardians?.id;

                // 2. Father Photo
                if (formData.fatherPhotoFile && fatherId) {
                    const fForm = new FormData();
                    fForm.append("file", formData.fatherPhotoFile);
                    await api.post(`/v1/media/guardian/${fatherId}/photo`, fForm, {
                        headers: { "Content-Type": "multipart/form-data" }
                    });
                }

                // 3. Mother Photo
                if (formData.motherPhotoFile && motherId) {
                    const mForm = new FormData();
                    mForm.append("file", formData.motherPhotoFile);
                    await api.post(`/v1/media/guardian/${motherId}/photo`, mForm, {
                        headers: { "Content-Type": "multipart/form-data" }
                    });
                }
            } catch (uploadErr) {
                console.error("Failed to upload some photos:", uploadErr);
                // We don't block the UI here, as the student is already created.
            }

            const primaryGuardian = rawStudent.student_guardians?.find((sg: any) => sg.is_primary_contact)?.guardians;
            const latestAdmission = rawStudent.student_admissions?.[0];

            const mappedStudent: StudentListItem = {
                id: rawStudent.cc || rawStudent.id || 0,
                cc: rawStudent.cc || rawStudent.id || 0,
                student_full_name: rawStudent.full_name,
                gr_number: rawStudent.gr_number,
                cc_number: rawStudent.cc,
                campus: rawStudent.campuses?.campus_name || "N/A",
                grade_and_section: latestAdmission ? `${latestAdmission.requested_grade}` : null,
                primary_guardian_name: primaryGuardian?.full_name,
                whatsapp_number: primaryGuardian?.whatsapp_number || primaryGuardian?.primary_phone,
                enrollment_status: rawStudent.status,
                financial_status_badge: 'Cleared',
                family_id: rawStudent.families?.id,
                household_name: rawStudent.families?.household_name,
                home_phone: rawStudent.families?.home_phone || rawStudent.home_phone,
                total_outstanding_balance: 0,
                advance_credit_balance: 0,
                primary_guardian_cnic: primaryGuardian?.cnic,
                date_of_birth: rawStudent.dob,
                gender: rawStudent.gender,
                registration_number: rawStudent.cc,
                date_of_admission: rawStudent.created_at,
                house_and_color: null,
                residential_address: rawStudent.families?.primary_address || primaryGuardian?.house_appt_name,
                father_name: rawStudent.student_guardians?.find((sg: any) => sg.relationship === 'Father')?.guardians?.full_name,
                class_id: rawStudent.class_id,
                campus_id: rawStudent.campus_id,
                academic_year: latestAdmission?.academic_year,
                siblings: rawStudent.families?.students
                    ?.filter((s: any) => s.cc !== rawStudent.cc)
                    ?.map((s: any) => ({
                        id: s.cc,
                        full_name: s.full_name,
                        cc_number: s.cc,
                        grade: s.student_admissions?.[0]?.requested_grade,
                        father_name: s.student_guardians?.find((sg: any) => sg.relationship === 'Father')?.guardians?.full_name,
                    })),
            };

            setSubmitSuccess(mappedStudent);
            setIsProfileModalOpen(true);

            // File attached documents into the vault. The registration is
            // already saved: a failure here is reported, never undone.
            // A guardian slot whose section was hidden again (emergency contact
            // switched back to a parent) is dropped, not filed on someone else.
            const toFile = Object.fromEntries(
                Object.entries(docSlots).filter(([, s]) => s.files.length && (s.role !== "guardian" || showDocGuardian)),
            );
            const fileCount = Object.keys(toFile).length;
            if (fileCount && rawStudent.cc) {
                const cc = Number(rawStudent.cc);
                setDocFiling({ cc, total: fileCount, done: 0, running: true, results: [] });
                void fileRegistrationDocuments(cc, toFile, guardianIdsFrom(rawStudent.student_guardians), (results) =>
                    setDocFiling((prev) => (prev && prev.cc === cc ? { ...prev, done: results.length, results } : prev)),
                ).then((results) => {
                    setDocFiling((prev) => (prev && prev.cc === cc ? { ...prev, running: false, results } : prev));
                    const failed = results.filter((r) => !r.ok).length;
                    if (failed) toast.error(`${failed} document${failed === 1 ? "" : "s"} could not be filed. The registration is saved.`);
                    else toast.success(`${results.length} document${results.length === 1 ? "" : "s"} filed into the student's Documents.`);
                });
            }
        } catch (err: unknown) {
            const axiosErr = err as { response?: { data?: { message?: string | string[]; statusCode?: number } } };
            const raw = axiosErr?.response?.data?.message;
            const msg = Array.isArray(raw)
                ? raw.join('; ')
                : (raw ?? 'Network error. Please check your connection and try again.');
            setSubmitError(msg);
        } finally {
            setIsSubmitting(false);
        }
    };

    if (isMetadataLoading) {
        return (
            <div className="flex flex-col items-center justify-center min-h-[400px] bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl shadow-sm space-y-4">
                <Loader2 className="w-10 h-10 text-primary animate-spin" />
                <p className="text-sm font-medium text-zinc-500 dark:text-zinc-400">Initializing form data...</p>
            </div>
        );
    }

    return (
        <>
        <div className="flex items-start justify-end gap-4 flex-wrap max-w-5xl mx-auto mb-4">
            <button
                type="button"
                onClick={() => setIsDemoOpen(true)}
                className="flex items-center gap-1.5 px-4 h-9 text-[11px] font-bold text-zinc-700 bg-white border border-zinc-200 rounded-xl hover:bg-zinc-50 transition-colors shrink-0 dark:bg-zinc-950 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-900"
            >
                <Play className="h-3.5 w-3.5" />
                DEMO
            </button>
        </div>
        <div className="bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl shadow-sm overflow-hidden flex flex-col md:flex-row max-w-5xl mx-auto">

            {/* Left Sidebar - Administrative Data */}
            <div className="w-full md:w-64 bg-zinc-50 dark:bg-zinc-900 border-b md:border-b-0 md:border-r border-zinc-200 dark:border-zinc-800 p-6 flex-shrink-0">
                <div className="flex flex-col items-center justify-center mb-8 gap-3">
                    <Image src={LogoImage} alt="TAFSync Logo" width={80} height={80} className="object-contain" priority unoptimized />
                    <h2 className="text-xl font-bold tracking-tight text-primary">TAFSync</h2>
                </div>

                <div className="space-y-4">
                    <h3 className="text-xs font-black text-zinc-500 dark:text-zinc-400 uppercase tracking-widest mb-2">Office Records</h3>
                    <div>
                        <label className="block text-[10px] font-black text-zinc-700 dark:text-zinc-300 mb-1 uppercase tracking-widest">Campus</label>
                        {campusPicker.isLocked ? (
                            <div className="w-full px-2 py-1.5 text-sm border border-zinc-300 dark:border-zinc-700 rounded bg-zinc-50 dark:bg-zinc-900">
                                {campusPicker.lockedCampus?.campus_name}
                            </div>
                        ) : (
                        <select name="campusId" value={formData.campusId || ""} onChange={handleInputChange} className="w-full px-2 py-1.5 text-sm border border-zinc-300 dark:border-zinc-700 rounded focus:border-primary focus:ring-1 focus:ring-primary outline-none bg-white dark:bg-zinc-950">
                            <option value="">Select Campus...</option>
                            {campusPicker.options.map(campus => (
                                <option key={campus.id} value={campus.id}>{campus.campus_name} ({campus.campus_code})</option>
                            ))}
                        </select>
                        )}
                    </div>
                    {isLegacyMode && (
                        <>
                            <div>
                                <label className="block text-[10px] font-black text-zinc-700 dark:text-zinc-300 mb-1 uppercase tracking-widest">C.C. #</label>
                                <input
                                    type="text"
                                    inputMode="numeric"
                                    value={legacyCc}
                                    onChange={(e) => setLegacyCc(e.target.value.replace(/[^\d]/g, ""))}
                                    placeholder="e.g. 4821"
                                    className="w-full px-2 py-1.5 text-sm font-mono border border-amber-300 dark:border-amber-800 rounded focus:border-primary focus:ring-1 focus:ring-primary outline-none bg-white dark:bg-zinc-950"
                                />
                            </div>
                            <div>
                                <label className="block text-[10px] font-black text-zinc-700 dark:text-zinc-300 mb-1 uppercase tracking-widest">G.R. #</label>
                                <div className="flex rounded border border-amber-300 dark:border-amber-800 overflow-hidden focus-within:border-primary focus-within:ring-1 focus-within:ring-primary">
                                    {currentCampusPrefix && (
                                        <span className="inline-flex items-center px-2.5 py-1.5 text-xs font-bold font-mono bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200 border-r border-amber-300 dark:border-amber-800 select-none shrink-0">
                                            {currentCampusPrefix}
                                        </span>
                                    )}
                                    <input
                                        type="text"
                                        value={legacyGr}
                                        onChange={(e) => setLegacyGr(e.target.value)}
                                        placeholder={currentCampusPrefix ? "e.g. 5832" : "e.g. A-5832"}
                                        className="w-full px-2 py-1.5 text-sm font-mono outline-none bg-white dark:bg-zinc-950"
                                    />
                                </div>
                                {currentCampusPrefix && legacyGr.trim() && !legacyGr.toUpperCase().startsWith(currentCampusPrefix.toUpperCase()) && (
                                    <p className="text-[10px] text-amber-600 dark:text-amber-400 mt-1 font-medium">
                                        Saved as: <span className="font-mono font-bold">{currentCampusPrefix}{legacyGr.trim()}</span>
                                    </p>
                                )}
                            </div>
                        </>
                    )}
                </div>

                <div className="mt-8 space-y-4">
                    <h3 className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider mb-2">Photographs</h3>
                    <div className="flex flex-col gap-3">
                        <RegistrationPhotoBox 
                            label='Candidate (1.5" x 2") <br /> Light Blue BG'
                            file={formData.photographFile}
                            existingUrl={linkedTest?.photo_url}
                            onChange={(f) => setFormData(prev => ({ ...prev, photographFile: f }))}
                            className="h-28 w-full"
                        />
                        <div className="flex gap-2">
                            <RegistrationPhotoBox 
                                label="Father"
                                file={formData.fatherPhotoFile}
                                existingUrl={formData.fatherPhotoUrl}
                                onChange={(f) => setFormData(prev => ({ ...prev, fatherPhotoFile: f }))}
                                className="h-20 w-1/2"
                            />
                            <RegistrationPhotoBox 
                                label="Mother"
                                file={formData.motherPhotoFile}
                                existingUrl={formData.motherPhotoUrl}
                                onChange={(f) => setFormData(prev => ({ ...prev, motherPhotoFile: f }))}
                                className="h-20 w-1/2"
                            />
                        </div>
                    </div>
                </div>
            </div>

            {/* Main Form Area */}
            <div className="flex-1 flex flex-col">

                {/* Wizard Header Sequence */}
                <div className="px-6 py-4 border-b border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 flex items-center justify-between gap-4 flex-wrap">
                    <div>
                        <h2 className="text-lg font-black text-zinc-900 dark:text-zinc-100 uppercase tracking-tight">Application for Registration (FORM #1)</h2>
                        <p className="text-sm text-zinc-500 dark:text-zinc-400">
                            Page {currentStep} of 3 — {currentStep === 1 ? 'Personal Data & Academic Target' : currentStep === 2 ? 'Contacts & Signatures' : 'Office Use Only & Documents'}
                        </p>
                        {isLegacyMode && (
                            <p className="text-[11px] font-black text-amber-700 dark:text-amber-400 uppercase tracking-widest mt-1">
                                Legacy student — enter original C.C. # and G.R. #. They will be enrolled immediately.
                            </p>
                        )}
                        {prefillCc && !isLegacyMode && (
                            <div className="flex items-center gap-3 mt-1">
                                <p className="text-[11px] font-black text-emerald-600 uppercase tracking-widest">
                                    Completing Quick Admission C.C. # {prefillCc}
                                </p>
                                <button
                                    type="button"
                                    onClick={() => setIsDeleteModalOpen(true)}
                                    className="flex items-center gap-1 text-[11px] font-black text-rose-500 hover:text-rose-600 uppercase tracking-widest transition-colors"
                                >
                                    <Trash2 className="h-3 w-3" />
                                    Delete This Record
                                </button>
                            </div>
                        )}
                        {linkedTest && !isLegacyMode && (
                            <div className="flex items-center gap-3 mt-1">
                                <p className="text-[11px] font-black text-emerald-600 uppercase tracking-widest">
                                    From admission test {linkedTest.app_no}{linkedTest.offered_class ? ` · offered ${linkedTest.offered_class}` : ""}
                                </p>
                                <button
                                    type="button"
                                    onClick={() => setLinkedTest(null)}
                                    className="text-[11px] font-black text-zinc-500 hover:text-zinc-700 uppercase tracking-widest transition-colors"
                                >
                                    Unlink
                                </button>
                            </div>
                        )}
                        {!linkedTest && testSkip && !isLegacyMode && (
                            <p className="text-[11px] font-black text-amber-700 dark:text-amber-400 uppercase tracking-widest mt-1">
                                No admission test: {testSkip.code === "OTHER" ? `Other — ${testSkip.note}` : testSkip.code.replace(/_/g, " ").toLowerCase()}
                            </p>
                        )}
                    </div>
                    <div className="flex items-center gap-3 flex-wrap">
                        <div className="flex rounded-lg border border-zinc-200 dark:border-zinc-700 overflow-hidden text-[11px] font-black uppercase tracking-widest">
                            <button
                                type="button"
                                onClick={enterNewAdmissionMode}
                                className={`px-3 py-2 transition-colors ${!isLegacyMode ? "bg-primary text-white" : "bg-white dark:bg-zinc-950 text-zinc-500 hover:bg-zinc-50 dark:hover:bg-zinc-900"}`}
                            >
                                New admission
                            </button>
                            <button
                                type="button"
                                onClick={enterLegacyMode}
                                className={`inline-flex items-center gap-1.5 px-3 py-2 transition-colors ${isLegacyMode ? "bg-amber-600 text-white" : "bg-white dark:bg-zinc-950 text-zinc-500 hover:bg-zinc-50 dark:hover:bg-zinc-900"}`}
                            >
                                <History className="h-3 w-3" />
                                Legacy student
                            </button>
                        </div>
                        {isPrefilling ? (
                            <div className="flex items-center gap-2 px-3 py-2 text-xs font-black text-zinc-400 uppercase tracking-wider">
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                Loading record…
                            </div>
                        ) : isLegacyMode ? (
                            <span
                                className="flex items-center gap-2 px-3 py-2 bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-lg text-zinc-400 text-xs font-black uppercase tracking-wider cursor-not-allowed"
                                title="Quick Admissions cannot be mixed with a legacy C.C. #"
                            >
                                Pending Quick Admissions
                            </span>
                        ) : (
                            <QuickAdmissionsPopup onSelect={prefillFromQuickAdmission} />
                        )}
                        <div className="hidden sm:flex items-center space-x-2">
                            {[1, 2, 3].map((step) => (
                                <div key={step} className={`h-2.5 w-10 rounded-full ${step === currentStep ? 'bg-primary' : step < currentStep ? 'bg-primary/40' : 'bg-zinc-200'}`} />
                            ))}
                        </div>
                    </div>
                </div>

                {/* Wizard Body (Scrollable) */}
                <div className="flex-1 p-6 sm:p-8 bg-zinc-50 dark:bg-zinc-900/50 overflow-y-auto min-h-[500px]">

                    {/* -- PAGE 1: PERSONAL DATA & TARGETS -- */}
                    {currentStep === 1 && (
                        <div className="space-y-8 animate-in fade-in duration-300">

                            {/* -- MULTI-FLAG SECTION -- */}
                            <section className="bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-lg p-3 mb-6 shadow-sm">
                                <div className="flex flex-col gap-4">
                                    <div className="flex items-center justify-between">
                                        <div className="flex items-center gap-2 px-2 py-1 bg-zinc-50 dark:bg-zinc-900 rounded-md border border-zinc-200 dark:border-zinc-800">
                                            <span className="text-[11px] font-black text-zinc-700 dark:text-zinc-300 uppercase tracking-widest select-none">Record Flags / Reminders</span>
                                        </div>
                                        <button 
                                            type="button" 
                                            onClick={addFlag}
                                            className="text-[10px] font-black text-primary hover:text-primary/80 uppercase tracking-widest flex items-center gap-1 transition-colors"
                                        >
                                            <Plus className="h-3 w-3" />
                                            Add Flag
                                        </button>
                                    </div>

                                    {formData.flags.length > 0 && (
                                        <div className="space-y-3 animate-in fade-in slide-in-from-top-1 duration-200">
                                            {formData.flags.map((flag) => (
                                                <div key={flag.id} className="grid grid-cols-1 md:grid-cols-[auto_1fr_auto] gap-3 items-center bg-zinc-50/50 dark:bg-zinc-900/50 p-2 rounded-lg border border-dashed border-zinc-200 dark:border-zinc-800">
                                                    <div className="flex items-center gap-2 min-w-[150px]">
                                                        <label className="shrink-0 text-[10px] font-black uppercase text-zinc-400">Remind:</label>
                                                        <input 
                                                            type="date" 
                                                            value={flag.reminderDate || ""} 
                                                            onChange={(e) => handleFlagChange(flag.id, 'reminderDate', e.target.value)} 
                                                            className="flex-1 px-2 py-1 bg-transparent border-b border-zinc-200 dark:border-zinc-800 text-xs font-bold outline-none focus:border-primary transition-colors" 
                                                        />
                                                    </div>
                                                    <div className="flex items-center gap-2">
                                                        <label className="shrink-0 text-[10px] font-black uppercase text-zinc-400">Note:</label>
                                                        <input 
                                                            type="text"
                                                            value={flag.description || ""} 
                                                            onChange={(e) => handleFlagChange(flag.id, 'description', e.target.value)} 
                                                            placeholder="Describe the flag..." 
                                                            className="flex-1 px-2 py-1 bg-transparent border-b border-zinc-200 dark:border-zinc-800 text-xs font-bold outline-none focus:border-primary transition-colors uppercase"
                                                        />
                                                    </div>
                                                    <button 
                                                        type="button" 
                                                        onClick={() => removeFlag(flag.id)}
                                                        className="text-zinc-400 hover:text-rose-500 transition-colors p-1"
                                                    >
                                                        <X className="h-4 w-4" />
                                                    </button>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                    {formData.flags.length === 0 && (
                                        <p className="text-[10px] text-zinc-400 italic px-2">No flags added. Click &quot;Add Flag&quot; to record important notes.</p>
                                    )}
                                </div>
                            </section>

                            <section>
                                <div className="border-b border-zinc-200 dark:border-zinc-800 pb-3 mb-5">
                                    <h3 className="text-base font-black text-zinc-900 dark:text-zinc-100 uppercase tracking-tight">1. Personal Data</h3>
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                    <div className="md:col-span-2">
                                        <label className="block text-[10px] font-black uppercase tracking-widest text-zinc-500 dark:text-zinc-400 mb-1.5">Candidate&apos;s Full Name (In Block Letters Only)</label>
                                        <input type="text" name="candidateName" value={formData.candidateName || ""} onChange={handleInputChange} className="w-full px-3 py-2 border border-zinc-300 dark:border-zinc-700 rounded-lg uppercase focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none" />
                                    </div>
                                    <div className="md:col-span-2">
                                        <div className="flex items-center justify-between mb-1.5">
                                            <label className="block text-[10px] font-black uppercase tracking-widest text-zinc-500 dark:text-zinc-400">Candidate&apos;s CNIC / B-Form</label>
                                            <div className="flex items-center gap-1.5">
                                                <input type="checkbox" name="isCandidateCnicForeign" id="candidateCnicForeign" checked={formData.isCandidateCnicForeign} onChange={handleInputChange} className="h-3 w-3 text-primary rounded" />
                                                <label htmlFor="candidateCnicForeign" className="text-[9px] font-black uppercase text-zinc-400 cursor-pointer">Foreign / Passport</label>
                                            </div>
                                        </div>
                                        <div className="relative">
                                            <input 
                                                type="text" 
                                                name="candidateCnic" 
                                                value={formData.candidateCnic || ""} 
                                                onChange={handleInputChange} 
                                                placeholder={formData.isCandidateCnicForeign ? "PASSPORT / ID #" : "XXXXX-XXXXXXX-X"} 
                                                className="w-full px-3 py-2 border border-zinc-300 dark:border-zinc-700 rounded-lg focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none" 
                                            />
                                        </div>
                                    </div>
                                    <div>
                                        <div className="flex items-center justify-between mb-1.5">
                                            <label className="block text-[10px] font-black uppercase tracking-widest text-zinc-500 dark:text-zinc-400">Father&apos;s CNIC (Optional)</label>
                                            <div className="flex items-center gap-1.5">
                                                <input type="checkbox" name="isFatherCnicForeign" id="fatherCnicForeign" checked={formData.isFatherCnicForeign} onChange={handleInputChange} className="h-3 w-3 text-primary rounded" />
                                                <label htmlFor="fatherCnicForeign" className="text-[9px] font-black uppercase text-zinc-400 cursor-pointer">Foreign / Passport</label>
                                            </div>
                                        </div>
                                        <div className="relative">
                                            <input type="text" name="fatherCnic" value={formData.fatherCnic || ""} onChange={handleInputChange} placeholder={formData.isFatherCnicForeign ? "PASSPORT / ID #" : "XXXXX-XXXXXXX-X"} className="w-full px-3 py-2 border border-zinc-300 dark:border-zinc-700 rounded-lg focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none mb-3" />
                                            {fetchingCnic === "father" && (
                                                <div className="absolute right-3 top-2.5">
                                                    <div className="animate-spin rounded-full h-4 w-4 border-2 border-primary border-t-transparent"></div>
                                                </div>
                                            )}
                                        </div>
                                        <label className="block text-[10px] font-black uppercase tracking-widest text-zinc-500 dark:text-zinc-400 mb-1.5">Father&apos;s Name (Optional)</label>
                                        <input type="text" name="fatherName" value={formData.fatherName || ""} onChange={handleInputChange} className="w-full px-3 py-2 border border-zinc-300 dark:border-zinc-700 rounded-lg uppercase focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none" />
                                    </div>
                                    <div>
                                        <div className="flex items-center justify-between mb-1.5">
                                            <label className="block text-[10px] font-black uppercase tracking-widest text-zinc-500 dark:text-zinc-400">Mother&apos;s CNIC (Optional)</label>
                                            <div className="flex items-center gap-1.5">
                                                <input type="checkbox" name="isMotherCnicForeign" id="motherCnicForeign" checked={formData.isMotherCnicForeign} onChange={handleInputChange} className="h-3 w-3 text-primary rounded" />
                                                <label htmlFor="motherCnicForeign" className="text-[9px] font-black uppercase text-zinc-400 cursor-pointer">Foreign / Passport</label>
                                            </div>
                                        </div>
                                        <div className="relative">
                                            <input type="text" name="motherCnic" value={formData.motherCnic || ""} onChange={handleInputChange} placeholder={formData.isMotherCnicForeign ? "PASSPORT / ID #" : "XXXXX-XXXXXXX-X"} className="w-full px-3 py-2 border border-zinc-300 dark:border-zinc-700 rounded-lg focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none mb-3" />
                                            {fetchingCnic === "mother" && (
                                                <div className="absolute right-3 top-2.5">
                                                    <div className="animate-spin rounded-full h-4 w-4 border-2 border-primary border-t-transparent"></div>
                                                </div>
                                            )}
                                        </div>
                                        <label className="block text-[10px] font-black uppercase tracking-widest text-zinc-500 dark:text-zinc-400 mb-1.5">Mother&apos;s Name (Optional)</label>
                                        <input type="text" name="motherName" value={formData.motherName || ""} onChange={handleInputChange} className="w-full px-3 py-2 border border-zinc-300 dark:border-zinc-700 rounded-lg uppercase focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none" />
                                    </div>
                                    {siblingFamilyId != null && (
                                        <div className="md:col-span-2">
                                            <SiblingDiscountNotice
                                                discount={siblingDiscount}
                                                loading={siblingLoading}
                                                isNewStudent
                                            />
                                        </div>
                                    )}                                    <div>
                                        <label className="block text-[10px] font-black uppercase tracking-widest text-zinc-500 dark:text-zinc-400 mb-1.5">Date of Birth</label>
                                        <div className="flex gap-2">
                                            <input type="text" name="dobDay" value={formData.dobDay || ""} onChange={handleInputChange} placeholder="DD" className="w-1/3 px-3 py-2 border border-zinc-300 dark:border-zinc-700 rounded-lg text-center" />
                                            <input type="text" name="dobMonth" value={formData.dobMonth || ""} onChange={handleInputChange} placeholder="MM" className="w-1/3 px-3 py-2 border border-zinc-300 dark:border-zinc-700 rounded-lg text-center" />
                                            <input type="text" name="dobYear" value={formData.dobYear || ""} onChange={handleInputChange} placeholder="YYYY" className="w-1/3 px-3 py-2 border border-zinc-300 dark:border-zinc-700 rounded-lg text-center" />
                                        </div>
                                    </div>
                                    <div>
                                        <label className="block text-[10px] font-black uppercase tracking-widest text-zinc-500 dark:text-zinc-400 mb-1.5">Age at time of registration</label>
                                        <div className="flex gap-2">
                                            <div className="relative w-full"><input type="text" name="ageYears" value={formData.ageYears || ""} onChange={handleInputChange} className="w-full px-3 py-2 border border-zinc-300 dark:border-zinc-700 rounded-lg pr-8" /><span className="absolute right-3 top-2.5 text-xs text-zinc-400 uppercase">Yrs</span></div>
                                        </div>
                                    </div>

                                    <div className="md:col-span-2 grid grid-cols-1 sm:grid-cols-3 gap-6">
                                        <div>
                                            <label className="block text-[10px] font-black uppercase tracking-widest text-zinc-500 dark:text-zinc-400 mb-1.5">Nationality</label>
                                            <select name="nationalityPakistani" value={String(formData.nationalityPakistani)} onChange={(e) => setFormData(prev => ({ ...prev, nationalityPakistani: e.target.value === 'true' }))} className="w-full px-3 py-2 border border-zinc-300 dark:border-zinc-700 rounded-lg bg-white dark:bg-zinc-950 uppercase text-xs font-bold">
                                                <option value="true">Pakistani</option>
                                                <option value="false">Other</option>
                                            </select>
                                        </div>
                                        <div>
                                            <label className="block text-[10px] font-black uppercase tracking-widest text-zinc-500 dark:text-zinc-400 mb-1.5">Gender</label>
                                            <select name="gender" value={formData.gender || ""} onChange={handleInputChange} className="w-full px-3 py-2 border border-zinc-300 dark:border-zinc-700 rounded-lg bg-white dark:bg-zinc-950 uppercase text-xs font-bold">
                                                <option value="">Select...</option>
                                                <option value="Male">Male</option>
                                                <option value="Female">Female</option>
                                            </select>
                                        </div>
                                        <div>
                                            <label className="block text-[10px] font-black uppercase tracking-widest text-zinc-500 dark:text-zinc-400 mb-1.5">Religion</label>
                                            <select name="religion" value={formData.religion || ""} onChange={handleInputChange} className="w-full px-3 py-2 border border-zinc-300 dark:border-zinc-700 rounded-lg bg-white dark:bg-zinc-950 uppercase text-xs font-bold">
                                                <option value="">Select...</option>
                                                <option value="Muslim">Muslim</option><option value="Christian">Christian</option><option value="Hindu">Hindu</option><option value="Others">Others</option>
                                            </select>
                                        </div>
                                    </div>

                                    <div className="md:col-span-2 grid grid-cols-3 gap-4">
                                        <div>
                                            <label className="block text-[10px] font-black uppercase tracking-widest text-zinc-500 dark:text-zinc-400 mb-1.5">Place of Birth: Country</label>
                                            <input type="text" name="birthCountry" value={formData.birthCountry || ""} onChange={handleInputChange} className="w-full px-3 py-2 border border-zinc-300 dark:border-zinc-700 rounded-lg uppercase text-sm font-medium" />
                                        </div>
                                        <div>
                                            <label className="block text-[10px] font-black uppercase tracking-widest text-zinc-500 dark:text-zinc-400 mb-1.5">Province</label>
                                            <input type="text" name="birthProvince" value={formData.birthProvince || ""} onChange={handleInputChange} className="w-full px-3 py-2 border border-zinc-300 dark:border-zinc-700 rounded-lg uppercase text-sm font-medium" />
                                        </div>
                                        <div>
                                            <label className="block text-[10px] font-black uppercase tracking-widest text-zinc-500 dark:text-zinc-400 mb-1.5">City</label>
                                            <input type="text" name="birthCity" value={formData.birthCity || ""} onChange={handleInputChange} className="w-full px-3 py-2 border border-zinc-300 dark:border-zinc-700 rounded-lg uppercase text-sm font-medium" />
                                        </div>
                                    </div>

                                    <div className="md:col-span-2">
                                        <div className="flex items-center justify-between mb-1.5 ml-1">
                                            <label className="block text-[10px] font-black uppercase tracking-widest text-zinc-500 dark:text-zinc-400">Identification Mark(s)</label>
                                            <div className="flex items-center gap-1.5">
                                                <input 
                                                    type="checkbox" 
                                                    name="isIdentificationMarksNA" 
                                                    id="na-id-marks" 
                                                    checked={formData.isIdentificationMarksNA} 
                                                    onChange={handleInputChange} 
                                                    className="h-3 w-3 text-primary rounded" 
                                                />
                                                <label htmlFor="na-id-marks" className="text-[10px] font-bold uppercase text-zinc-400 cursor-pointer">N/A</label>
                                            </div>
                                        </div>
                                        <input type="text" name="identificationMarks" value={formData.isIdentificationMarksNA ? "N/A" : (formData.identificationMarks || "")} onChange={handleInputChange} disabled={formData.isIdentificationMarksNA} className={`w-full px-3 py-2 border border-zinc-300 dark:border-zinc-700 rounded-lg uppercase text-sm font-medium focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none disabled:cursor-not-allowed ${formData.isIdentificationMarksNA ? 'opacity-50 bg-zinc-50' : ''}`} />
                                    </div>
                                </div>
                            </section>

                            {/* Section: Previous Schooling */}
                            <section>
                                <div className="border-b border-zinc-200 dark:border-zinc-800 pb-3 mb-5 mt-8 flex justify-between items-end">
                                    <h3 className="text-base font-black text-zinc-900 dark:text-zinc-100 uppercase tracking-tight">2. Previous Schooling Details</h3>
                                    <span className="text-[10px] font-bold text-zinc-400 uppercase tracking-tight italic mb-1">Starting with the last school attended</span>
                                </div>
                                <div className="space-y-4">
                                    {formData.previousSchools.map((school, index) => (
                                        <div key={school.id} className="p-4 border border-zinc-200 dark:border-zinc-800 rounded-xl bg-white dark:bg-zinc-950 relative group">
                                            <div className="absolute -left-2.5 top-4 bg-primary text-white text-xs w-5 h-5 rounded-full flex items-center justify-center font-bold">{index + 1}</div>
                                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                                <div>
                                                    <label className="block text-[10px] font-black uppercase tracking-widest text-zinc-500 dark:text-zinc-400 mb-1">Name of School</label>
                                                    <input type="text" value={school.name || ""} onChange={(e) => handleSchoolChange(school.id, 'name', e.target.value.toUpperCase())} className="w-full px-3 py-1.5 text-sm border border-zinc-300 dark:border-zinc-700 rounded-md uppercase" />
                                                </div>
                                                <div>
                                                    <label className="block text-[10px] font-black uppercase tracking-widest text-zinc-500 dark:text-zinc-400 mb-1">Location</label>
                                                    <input type="text" value={school.location || ""} onChange={(e) => handleSchoolChange(school.id, 'location', e.target.value.toUpperCase())} className="w-full px-3 py-1.5 text-sm border border-zinc-300 dark:border-zinc-700 rounded-md uppercase" />
                                                </div>
                                                <div className="grid grid-cols-2 gap-3">
                                                    <div>
                                                        <label className="block text-[10px] font-black uppercase tracking-widest text-zinc-500 dark:text-zinc-400 mb-1">From Class</label>
                                                        <input type="text" placeholder="E.G. NURSERY" value={school.classStudiedFrom || ""} onChange={(e) => handleSchoolChange(school.id, 'classStudiedFrom', e.target.value.toUpperCase())} className="w-full px-3 py-1.5 text-sm border border-zinc-300 dark:border-zinc-700 rounded-md uppercase" />
                                                    </div>
                                                    <div>
                                                        <label className="block text-[10px] font-black uppercase tracking-widest text-zinc-500 dark:text-zinc-400 mb-1">To Class</label>
                                                        <input type="text" placeholder="E.G. PREP" value={school.classStudiedTo || ""} onChange={(e) => handleSchoolChange(school.id, 'classStudiedTo', e.target.value.toUpperCase())} className="w-full px-3 py-1.5 text-sm border border-zinc-300 dark:border-zinc-700 rounded-md uppercase" />
                                                    </div>
                                                </div>
                                                <div className="flex gap-2 items-end">
                                                    <div className="flex-1">
                                                        <label className="block text-[10px] font-black uppercase tracking-widest text-zinc-500 dark:text-zinc-400 mb-1">Reason for Leaving</label>
                                                        <input type="text" value={school.reasonForLeaving || ""} onChange={(e) => handleSchoolChange(school.id, 'reasonForLeaving', e.target.value.toUpperCase())} className="w-full px-3 py-1.5 text-sm border border-zinc-300 dark:border-zinc-700 rounded-md uppercase" />
                                                    </div>
                                                    <button type="button" onClick={() => removePreviousSchool(school.id)} disabled={formData.previousSchools.length === 1} className="py-1.5 px-3 text-sm border border-red-200 text-red-600 rounded-md hover:bg-red-50 disabled:opacity-50 transition-colors">Del</button>
                                                </div>
                                            </div>
                                        </div>
                                    ))}
                                    <button type="button" onClick={addPreviousSchool} className="text-sm font-medium text-primary hover:text-primary/80">+ Add another school</button>
                                </div>
                            </section>

                            {/* Section: Target System */}
                            <section>
                                <div className="border-b border-zinc-200 dark:border-zinc-800 pb-3 mb-5 mt-8 flex justify-between items-center">
                                    <h3 className="text-base font-black text-zinc-900 dark:text-zinc-100 uppercase tracking-tight">3. Admission Required In</h3>
                                    <div className="flex flex-col items-end">
                                        <div className="relative" ref={yearDropdownRef}>
                                            <label className="text-[10px] font-black text-zinc-400 uppercase tracking-widest mr-2">Academic Year</label>
                                            <button
                                                onClick={() => setShowYearDropdown(!showYearDropdown)}
                                                className="inline-flex items-center gap-2 px-4 py-2 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl text-[12px] font-bold hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-all border-primary/20 shadow-sm"
                                            >
                                                <Calendar className="h-3.5 w-3.5 text-primary" />
                                                <span className="text-zinc-900 dark:text-zinc-100">{academicYear}</span>
                                            </button>

                                            {showYearDropdown && (
                                                <div className="absolute top-full right-0 mt-2 bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-xl z-50 overflow-hidden animate-in fade-in slide-in-from-top-2 duration-200 min-w-[240px]">
                                                    <div className="p-2 border-b border-zinc-100 dark:border-zinc-900 flex items-center justify-between bg-zinc-50/50 dark:bg-zinc-900/50">
                                                        <button
                                                            onClick={() => setBaseYear(prev => prev - 12)}
                                                            className="p-1 hover:bg-white dark:hover:bg-zinc-800 rounded-lg transition-all"
                                                        >
                                                            <ChevronLeft className="h-3.5 w-3.5 text-zinc-500" />
                                                        </button>
                                                        <span className="text-[10px] font-black uppercase tracking-widest text-zinc-400">
                                                            {baseYear} - {baseYear + 11}
                                                        </span>
                                                        <button
                                                            onClick={() => setBaseYear(prev => prev + 12)}
                                                            className="p-1 hover:bg-white dark:hover:bg-zinc-800 rounded-lg transition-all"
                                                        >
                                                            <ChevronRight className="h-3.5 w-3.5 text-zinc-500" />
                                                        </button>
                                                    </div>
                                                    <div className="p-2 grid grid-cols-2 gap-1">
                                                        {Array.from({ length: 12 }, (_, i) => {
                                                            const start = baseYear + i;
                                                            const year = `${start}-${start + 1}`;
                                                            return (
                                                                <button
                                                                    key={year}
                                                                    onClick={() => {
                                                                        academicYearChosenRef.current = true;
                                                                        setAcademicYear(year);
                                                                        setShowYearDropdown(false);
                                                                    }}
                                                                    className={`px-2 py-2 text-center text-[11px] font-bold rounded-lg transition-all border ${academicYear === year ? "bg-primary text-white border-primary shadow-sm" : "hover:bg-zinc-50 dark:hover:bg-zinc-900 text-zinc-600 dark:text-zinc-400 border-transparent"}`}
                                                                >
                                                                    {year}
                                                                </button>
                                                            );
                                                        })}
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                </div>                                <div className="grid grid-cols-1 md:grid-cols-3 gap-6 relative">
                                    {/* O-Level Block */}
                                    {hasCambridge && (
                                        <div 
                                            onClick={() => handleInputChange({ target: { name: 'admissionSystem', value: 'cambridge' } } as any)}
                                            className={`group relative overflow-hidden border-2 rounded-2xl p-5 cursor-pointer transition-all duration-500 hover:shadow-xl hover:-translate-y-1 ${formData.admissionSystem === "cambridge" ? 'border-primary bg-primary/5 ring-4 ring-primary/10' : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 grayscale hover:grayscale-0 opacity-70 hover:opacity-100'}`}
                                        >
                                            <div className="flex items-center justify-between mb-6">
                                                <div className={`p-3 rounded-xl transition-colors duration-500 ${formData.admissionSystem === "cambridge" ? 'bg-primary text-white shadow-lg shadow-primary/20' : 'bg-zinc-100 dark:bg-zinc-900 text-zinc-400 group-hover:bg-primary/10 group-hover:text-primary'}`}>
                                                    <GraduationCap className="h-6 w-6" />
                                                </div>
                                                <div className={`h-6 w-6 rounded-full border-2 flex items-center justify-center transition-all duration-500 ${formData.admissionSystem === "cambridge" ? 'border-primary bg-primary' : 'border-zinc-300 dark:border-zinc-700'}`}>
                                                    {formData.admissionSystem === "cambridge" && <div className="h-2 w-2 rounded-full bg-white animate-in zoom-in duration-300" />}
                                                </div>
                                            </div>
                                            <h4 className={`text-sm font-black uppercase tracking-tight mb-4 transition-colors duration-500 ${formData.admissionSystem === "cambridge" ? 'text-primary' : 'text-zinc-600 dark:text-zinc-400 group-hover:text-primary'}`}>Cambridge GCE O&apos; Level System</h4>
                                            <div className={`grid grid-cols-1 gap-y-1 transition-all duration-500 ${formData.admissionSystem !== 'cambridge' ? 'max-h-0 opacity-0 pointer-events-none' : 'max-h-[600px] opacity-100'}`}>
                                                {cambridgeClasses.map(cls => (
                                                    <div 
                                                        key={cls} 
                                                        onClick={(e) => { e.stopPropagation(); handleInputChange({ target: { name: 'admissionLevel', value: cls } } as any); }}
                                                        className={`flex items-center gap-3 p-1.5 rounded-lg transition-all hover:bg-primary/10 cursor-pointer group/item ${formData.admissionLevel === cls && formData.admissionSystem === "cambridge" ? 'bg-primary/10 translate-x-1' : ''}`}
                                                    >
                                                        <div className={`h-3 w-3 rounded-full border transition-all ${formData.admissionLevel === cls && formData.admissionSystem === "cambridge" ? 'border-primary bg-primary' : 'border-zinc-300 dark:border-zinc-700'}`} />
                                                        <label className={`text-xs font-bold transition-colors cursor-pointer ${formData.admissionLevel === cls && formData.admissionSystem === "cambridge" ? 'text-primary' : 'text-zinc-500 dark:text-zinc-400 group-hover/item:text-primary'}`}>{cls}</label>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    )}

                                    {/* Secondary Block */}
                                    {hasSecondary && (
                                        <div 
                                            onClick={() => handleInputChange({ target: { name: 'admissionSystem', value: 'secondary' } } as any)}
                                            className={`group relative overflow-hidden border-2 rounded-2xl p-5 cursor-pointer transition-all duration-500 hover:shadow-xl hover:-translate-y-1 ${formData.admissionSystem === "secondary" ? 'border-secondary bg-secondary/5 ring-4 ring-secondary/10' : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 grayscale hover:grayscale-0 opacity-70 hover:opacity-100'}`}
                                        >
                                            <div className="flex items-center justify-between mb-6">
                                                <div className={`p-3 rounded-xl transition-colors duration-500 ${formData.admissionSystem === "secondary" ? 'bg-secondary text-white shadow-lg shadow-secondary/20' : 'bg-zinc-100 dark:bg-zinc-900 text-zinc-400 group-hover:bg-secondary/10 group-hover:text-secondary'}`}>
                                                    <BookOpen className="h-6 w-6" />
                                                </div>
                                                <div className={`h-6 w-6 rounded-full border-2 flex items-center justify-center transition-all duration-500 ${formData.admissionSystem === "secondary" ? 'border-secondary bg-secondary' : 'border-zinc-300 dark:border-zinc-700'}`}>
                                                    {formData.admissionSystem === "secondary" && <div className="h-2 w-2 rounded-full bg-white animate-in zoom-in duration-300" />}
                                                </div>
                                            </div>
                                            <h4 className={`text-sm font-black uppercase tracking-tight mb-4 transition-colors duration-500 ${formData.admissionSystem === "secondary" ? 'text-secondary' : 'text-zinc-600 dark:text-zinc-400 group-hover:text-secondary'}`}>Secondary System of Studies</h4>
                                            <div className={`grid grid-cols-1 gap-y-1 transition-all duration-500 ${formData.admissionSystem !== 'secondary' ? 'max-h-0 opacity-0 pointer-events-none' : 'max-h-[600px] opacity-100'}`}>
                                                {secondaryClasses.map(cls => (
                                                    <div 
                                                        key={cls} 
                                                        onClick={(e) => { e.stopPropagation(); handleInputChange({ target: { name: 'admissionLevel', value: cls } } as any); }}
                                                        className={`flex items-center gap-3 p-1.5 rounded-lg transition-all hover:bg-secondary/10 cursor-pointer group/item ${formData.admissionLevel === cls && formData.admissionSystem === "secondary" ? 'bg-secondary/10 translate-x-1' : ''}`}
                                                    >
                                                        <div className={`h-3 w-3 rounded-full border transition-all ${formData.admissionLevel === cls && formData.admissionSystem === "secondary" ? 'border-secondary bg-secondary' : 'border-zinc-300 dark:border-zinc-700'}`} />
                                                        <label className={`text-xs font-bold transition-colors cursor-pointer ${formData.admissionLevel === cls && formData.admissionSystem === "secondary" ? 'text-secondary' : 'text-zinc-500 dark:text-zinc-400 group-hover/item:text-secondary'}`}>{cls}</label>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    )}

                                    {/* A-Level Block */}
                                    {hasALevel && (
                                        <div 
                                            onClick={() => handleInputChange({ target: { name: 'admissionSystem', value: 'alevel' } } as any)}
                                            className={`group relative overflow-hidden border-2 rounded-2xl p-5 cursor-pointer transition-all duration-500 hover:shadow-xl hover:-translate-y-1 ${formData.admissionSystem === "alevel" ? 'border-amber-500 bg-amber-500/5 ring-4 ring-amber-500/10' : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 grayscale hover:grayscale-0 opacity-70 hover:opacity-100'}`}
                                        >
                                            <div className="flex items-center justify-between mb-6">
                                                <div className={`p-3 rounded-xl transition-colors duration-500 ${formData.admissionSystem === "alevel" ? 'bg-amber-500 text-white shadow-lg shadow-amber-500/20' : 'bg-zinc-100 dark:bg-zinc-900 text-zinc-400 group-hover:bg-amber-500/10 group-hover:text-amber-500'}`}>
                                                    <ShieldCheck className="h-6 w-6" />
                                                </div>
                                                <div className={`h-6 w-6 rounded-full border-2 flex items-center justify-center transition-all duration-500 ${formData.admissionSystem === "alevel" ? 'border-amber-500 bg-amber-500' : 'border-zinc-300 dark:border-zinc-700'}`}>
                                                    {formData.admissionSystem === "alevel" && <div className="h-2 w-2 rounded-full bg-white animate-in zoom-in duration-300" />}
                                                </div>
                                            </div>
                                            <h4 className={`text-sm font-black uppercase tracking-tight mb-4 transition-colors duration-500 ${formData.admissionSystem === "alevel" ? 'text-amber-600' : 'text-zinc-600 dark:text-zinc-400 group-hover:text-amber-600'}`}>Cambridge GCE A&apos; Level System</h4>
                                            <div className={`grid grid-cols-1 gap-y-1 transition-all duration-500 ${formData.admissionSystem !== 'alevel' ? 'max-h-0 opacity-0 pointer-events-none' : 'max-h-[600px] opacity-100'}`}>
                                                {aLevelClasses.map(cls => (
                                                    <div 
                                                        key={cls} 
                                                        onClick={(e) => { e.stopPropagation(); handleInputChange({ target: { name: 'admissionLevel', value: cls } } as any); }}
                                                        className={`flex items-center gap-3 p-1.5 rounded-lg transition-all hover:bg-amber-500/10 cursor-pointer group/item ${formData.admissionLevel === cls && formData.admissionSystem === "alevel" ? 'bg-amber-500/10 translate-x-1' : ''}`}
                                                    >
                                                        <div className={`h-3 w-3 rounded-full border transition-all ${formData.admissionLevel === cls && formData.admissionSystem === "alevel" ? 'border-amber-500 bg-amber-500' : 'border-zinc-300 dark:border-zinc-700'}`} />
                                                        <label className={`text-xs font-bold transition-colors cursor-pointer ${formData.admissionLevel === cls && formData.admissionSystem === "alevel" ? 'text-amber-600' : 'text-zinc-500 dark:text-zinc-400 group-hover/item:text-amber-600'}`}>{cls}</label>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    )}

                                    {/* A-Level Detailed Sections */}
                                    {formData.admissionSystem === "alevel" && (formData.admissionLevel === "AS Level" || formData.admissionLevel === "A2 Level") && (
                                        <div className="md:col-span-3 space-y-10 animate-in slide-in-from-top-6 duration-700 mt-8">
                                            {/* 1b. Subjects Required */}
                                            <div className="relative group/section">
                                                <div className="absolute -inset-1 bg-gradient-to-r from-amber-500/10 to-orange-500/10 rounded-3xl blur-xl opacity-0 group-hover/section:opacity-100 transition-opacity duration-700" />
                                                <div className="relative bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-8 shadow-sm">
                                                    <div className="flex items-center gap-4 mb-10">
                                                        <div className="h-10 w-1 bg-amber-500 rounded-full" />
                                                        <h4 className="text-lg font-black uppercase tracking-tight text-zinc-800 dark:text-zinc-100">Subjects Required for A level Studies</h4>
                                                    </div>
                                                    
                                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-12">
                                                        {/* Group A */}
                                                        <div>
                                                            <div className="flex items-center gap-3 mb-6 px-2">
                                                                <Star className="h-4 w-4 text-amber-500 fill-amber-500" />
                                                                <p className="text-xs font-black uppercase tracking-widest text-zinc-400">Group A Subjects</p>
                                                            </div>
                                                            <div className="grid grid-cols-1 gap-2">
                                                                {A_LEVEL_SUBJECTS_GROUP_A.map(sub => {
                                                                    const isSelected = formData.preferredALevelSubjectsGroupA.includes(sub.code);
                                                                    return (
                                                                        <label 
                                                                            key={sub.code} 
                                                                            className={`flex items-center justify-between p-3.5 rounded-2xl transition-all duration-300 cursor-pointer border-2 ${isSelected ? 'border-amber-500 bg-amber-500/5 shadow-sm' : 'border-zinc-100 dark:border-zinc-900 hover:border-zinc-200 dark:hover:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-900/50'}`}
                                                                        >
                                                                            <div className="flex items-center gap-4">
                                                                                <div className={`h-5 w-5 rounded-md border-2 flex items-center justify-center transition-all ${isSelected ? 'bg-amber-500 border-amber-500' : 'border-zinc-300 dark:border-zinc-700'}`}>
                                                                                    {isSelected && <CheckCircle className="h-3.5 w-3.5 text-white" />}
                                                                                </div>
                                                                                <input 
                                                                                    type="checkbox" 
                                                                                    className="hidden"
                                                                                    checked={isSelected}
                                                                                    onChange={() => handleALevelSubjectToggle('A', sub.code)}
                                                                                />
                                                                                <span className={`text-xs font-black transition-colors ${isSelected ? 'text-amber-600' : 'text-zinc-600 dark:text-zinc-400'}`}>{sub.name}</span>
                                                                            </div>
                                                                            <span className={`text-[10px] font-mono font-bold ${isSelected ? 'text-amber-400' : 'text-zinc-400'}`}>{sub.code}</span>
                                                                        </label>
                                                                    );
                                                                })}
                                                            </div>
                                                        </div>
                                                        {/* Group B */}
                                                        <div>
                                                            <div className="flex items-center gap-3 mb-6 px-2">
                                                                <Award className="h-4 w-4 text-amber-500 fill-amber-500" />
                                                                <p className="text-xs font-black uppercase tracking-widest text-zinc-400">Group B Subjects</p>
                                                            </div>
                                                            <div className="grid grid-cols-1 gap-2">
                                                                {A_LEVEL_SUBJECTS_GROUP_B.map(sub => {
                                                                    const isSelected = formData.preferredALevelSubjectsGroupB.includes(sub.code);
                                                                    return (
                                                                        <label 
                                                                            key={sub.code} 
                                                                            className={`flex items-center justify-between p-3.5 rounded-2xl transition-all duration-300 cursor-pointer border-2 ${isSelected ? 'border-amber-500 bg-amber-500/5 shadow-sm' : 'border-zinc-100 dark:border-zinc-900 hover:border-zinc-200 dark:hover:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-900/50'}`}
                                                                        >
                                                                            <div className="flex items-center gap-4">
                                                                                <div className={`h-5 w-5 rounded-md border-2 flex items-center justify-center transition-all ${isSelected ? 'bg-amber-500 border-amber-500' : 'border-zinc-300 dark:border-zinc-700'}`}>
                                                                                    {isSelected && <CheckCircle className="h-3.5 w-3.5 text-white" />}
                                                                                </div>
                                                                                <input 
                                                                                    type="checkbox" 
                                                                                    className="hidden"
                                                                                    checked={isSelected}
                                                                                    onChange={() => handleALevelSubjectToggle('B', sub.code)}
                                                                                />
                                                                                <span className={`text-xs font-black transition-colors ${isSelected ? 'text-amber-600' : 'text-zinc-600 dark:text-zinc-400'}`}>{sub.name}</span>
                                                                            </div>
                                                                            <span className={`text-[10px] font-mono font-bold ${isSelected ? 'text-amber-400' : 'text-zinc-400'}`}>{sub.code}</span>
                                                                        </label>
                                                                    );
                                                                })}
                                                            </div>
                                                        </div>
                                                    </div>
                                                </div>
                                            </div>

                                            {/* 1c. Academic Background */}
                                            <div className="relative group/section">
                                                <div className="absolute -inset-1 bg-gradient-to-r from-zinc-500/10 to-primary/10 rounded-3xl blur-xl opacity-0 group-hover/section:opacity-100 transition-opacity duration-700" />
                                                <div className="relative bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-8 shadow-sm">
                                                    <div className="flex items-center gap-4 mb-10">
                                                        <div className="h-10 w-1 bg-zinc-900 dark:bg-zinc-100 rounded-full" />
                                                        <h4 className="text-lg font-black uppercase tracking-tight text-zinc-800 dark:text-zinc-100">Academic Background</h4>
                                                    </div>

                                                    {formData.admissionLevel === 'AS Level' ? (
                                                        <div className="space-y-12">
                                                            {/* 1. MOCK EXAMINATIONS RESULT */}
                                                            <div>
                                                                <div className="flex items-center gap-2 mb-6 px-1">
                                                                    <BookText className="h-4 w-4 text-zinc-400" />
                                                                    <p className="text-[10px] font-black uppercase tracking-widest text-zinc-400">
                                                                        MOCK EXAMINATIONS RESULT
                                                                    </p>
                                                                </div>
                                                                <div className="grid grid-cols-2 md:grid-cols-6 gap-6 mb-8">
                                                                    {[
                                                                        { id: 'astar', label: 'A*s', color: 'from-amber-400 to-orange-500' },
                                                                        { id: 'a', label: 'As', color: 'from-emerald-400 to-teal-600' },
                                                                        { id: 'b', label: 'Bs', color: 'from-blue-400 to-indigo-600' },
                                                                        { id: 'c', label: 'Cs', color: 'from-zinc-400 to-zinc-600' },
                                                                        { id: 'd', label: 'Ds', color: 'from-zinc-300 to-zinc-500' },
                                                                        { id: 'e', label: 'Es', color: 'from-zinc-200 to-zinc-400' },
                                                                    ].map(item => {
                                                                        const val = (formData.mockResultCounts as any)[item.id];
                                                                        const hasValue = val && val !== "0" && val !== "";
                                                                        return (
                                                                            <div key={`mock-${item.id}`} className="relative group/grade">
                                                                                {hasValue && <div className={`absolute -inset-0.5 bg-gradient-to-br ${item.color} rounded-2xl blur opacity-20 group-hover/grade:opacity-40 transition-opacity`} />}
                                                                                <div className={`relative bg-zinc-50 dark:bg-zinc-900/50 p-4 rounded-2xl border-2 transition-all duration-300 ${hasValue ? 'border-zinc-200 dark:border-zinc-800' : 'border-transparent'}`}>
                                                                                    <label className="block text-[10px] font-black uppercase tracking-widest text-zinc-400 mb-2 text-center">{item.label}</label>
                                                                                    <input 
                                                                                        type="text" 
                                                                                        value={val || ""}
                                                                                        onChange={(e) => handleMockResultChange(item.id, e.target.value)}
                                                                                        placeholder="0"
                                                                                        className={`w-full px-1 py-1 bg-white dark:bg-zinc-950 border-2 rounded-xl text-base font-black text-center outline-none transition-all ${hasValue ? 'border-primary/20 text-primary' : 'border-zinc-100 dark:border-zinc-800 text-zinc-400'}`} 
                                                                                    />
                                                                                </div>
                                                                            </div>
                                                                        );
                                                                    })}
                                                                </div>

                                                                <div className="space-y-4">
                                                                    <div className="flex items-center justify-between px-1">
                                                                        <div className="flex items-center gap-2">
                                                                            <Star className="h-4 w-4 text-zinc-400" />
                                                                            <p className="text-[10px] font-black uppercase tracking-widest text-zinc-400">
                                                                                GRADES IN MOCK EXAMINATIONS FOR SUBJECTS OF CHOICE AT O LEVEL
                                                                            </p>
                                                                        </div>
                                                                        <button 
                                                                            type="button" 
                                                                            onClick={addMockSubject}
                                                                            className="group flex items-center gap-2 px-5 py-2.5 bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 rounded-xl text-[10px] font-black uppercase tracking-widest hover:scale-105 active:scale-95 transition-all shadow-lg shadow-zinc-200 dark:shadow-none"
                                                                        >
                                                                            <Plus className="h-3.5 w-3.5 group-hover:rotate-90 transition-transform duration-300" />
                                                                            Add Subject
                                                                        </button>
                                                                    </div>
                                                                    <div className="overflow-hidden border border-zinc-100 dark:border-zinc-900 rounded-3xl bg-zinc-50/50 dark:bg-zinc-900/30">
                                                                        <table className="w-full text-left border-collapse">
                                                                            <thead>
                                                                                <tr className="bg-zinc-100/50 dark:bg-zinc-900/50 border-b border-zinc-200/50 dark:border-zinc-800/50">
                                                                                    <th className="px-6 py-4 text-[10px] font-black uppercase tracking-widest text-zinc-500">SUBJECTS</th>
                                                                                    <th className="px-6 py-4 text-[10px] font-black uppercase tracking-widest text-zinc-500 text-center border-l border-zinc-200/50 dark:border-zinc-800/50">SUBJECT CODES</th>
                                                                                    <th className="px-6 py-4 text-[10px] font-black uppercase tracking-widest text-zinc-500 text-center border-l border-zinc-200/50 dark:border-zinc-800/50">GRADES</th>
                                                                                    <th className="w-14"></th>
                                                                                </tr>
                                                                            </thead>
                                                                            <tbody className="divide-y divide-zinc-200/30 dark:divide-zinc-800/30">
                                                                                {formData.mockSubjectsDetails.map((row) => (
                                                                                    <tr key={row.id} className="group/row transition-colors hover:bg-white dark:hover:bg-zinc-900/50">
                                                                                        <td className="px-3 py-2">
                                                                                            <input 
                                                                                                type="text" 
                                                                                                value={row.subject} 
                                                                                                onChange={(e) => handleMockSubjectChange(row.id, 'subject', e.target.value)}
                                                                                                placeholder="SUBJECT NAME"
                                                                                                className="w-full px-4 py-2.5 text-xs font-black uppercase bg-transparent outline-none focus:bg-primary/5 rounded-xl transition-all placeholder:text-zinc-300 dark:placeholder:text-zinc-700" 
                                                                                            />
                                                                                        </td>
                                                                                        <td className="px-3 py-2 border-l border-zinc-200/30 dark:border-zinc-800/30">
                                                                                            <input 
                                                                                                type="text" 
                                                                                                value={row.subjectCode || ""} 
                                                                                                onChange={(e) => handleMockSubjectChange(row.id, 'subjectCode', e.target.value)}
                                                                                                placeholder="CODE"
                                                                                                className="w-full px-4 py-2.5 text-xs font-black uppercase bg-transparent text-center outline-none focus:bg-primary/5 rounded-xl transition-all placeholder:text-zinc-300 dark:placeholder:text-zinc-700" 
                                                                                            />
                                                                                        </td>
                                                                                        <td className="px-3 py-2 border-l border-zinc-200/30 dark:border-zinc-800/30">
                                                                                            <input 
                                                                                                type="text" 
                                                                                                value={row.mockGrade} 
                                                                                                onChange={(e) => handleMockSubjectChange(row.id, 'mockGrade', e.target.value)}
                                                                                                placeholder="GRADE"
                                                                                                className="w-full px-4 py-2.5 text-xs font-black uppercase bg-transparent text-center outline-none focus:bg-primary/5 rounded-xl transition-all placeholder:text-zinc-300 dark:placeholder:text-zinc-700" 
                                                                                            />
                                                                                        </td>
                                                                                        <td className="px-3 py-2 text-center">
                                                                                            <button 
                                                                                                type="button" 
                                                                                                onClick={() => removeMockSubject(row.id)}
                                                                                                disabled={formData.mockSubjectsDetails.length === 1}
                                                                                                className="p-2.5 text-zinc-300 hover:text-red-500 disabled:opacity-0 transition-all hover:scale-110 active:scale-95"
                                                                                            >
                                                                                                <X className="h-5 w-5" />
                                                                                            </button>
                                                                                        </td>
                                                                                    </tr>
                                                                                ))}
                                                                            </tbody>
                                                                        </table>
                                                                    </div>
                                                                </div>
                                                            </div>

                                                            {/* 2. O2 EXAMINATIONS RESULT */}
                                                            <div className="pt-6 border-t border-zinc-200 dark:border-zinc-800">
                                                                <div className="flex items-center gap-2 mb-6 px-1">
                                                                    <BookText className="h-4 w-4 text-zinc-400" />
                                                                    <p className="text-[10px] font-black uppercase tracking-widest text-zinc-400">
                                                                        O2 EXAMINATIONS RESULT
                                                                    </p>
                                                                </div>
                                                                <div className="grid grid-cols-2 md:grid-cols-6 gap-6 mb-8">
                                                                    {[
                                                                        { id: 'astar', label: 'A*s', color: 'from-amber-400 to-orange-500' },
                                                                        { id: 'a', label: 'As', color: 'from-emerald-400 to-teal-600' },
                                                                        { id: 'b', label: 'Bs', color: 'from-blue-400 to-indigo-600' },
                                                                        { id: 'c', label: 'Cs', color: 'from-zinc-400 to-zinc-600' },
                                                                        { id: 'd', label: 'Ds', color: 'from-zinc-300 to-zinc-500' },
                                                                        { id: 'e', label: 'Es', color: 'from-zinc-200 to-zinc-400' },
                                                                    ].map(item => {
                                                                        const val = (formData.o2ResultCounts as any)[item.id];
                                                                        const hasValue = val && val !== "0" && val !== "";
                                                                        return (
                                                                            <div key={`o2-${item.id}`} className="relative group/grade">
                                                                                {hasValue && <div className={`absolute -inset-0.5 bg-gradient-to-br ${item.color} rounded-2xl blur opacity-20 group-hover/grade:opacity-40 transition-opacity`} />}
                                                                                <div className={`relative bg-zinc-50 dark:bg-zinc-900/50 p-4 rounded-2xl border-2 transition-all duration-300 ${hasValue ? 'border-zinc-200 dark:border-zinc-800' : 'border-transparent'}`}>
                                                                                    <label className="block text-[10px] font-black uppercase tracking-widest text-zinc-400 mb-2 text-center">{item.label}</label>
                                                                                    <input 
                                                                                        type="text" 
                                                                                        value={val || ""}
                                                                                        onChange={(e) => handleO2ResultChange(item.id, e.target.value)}
                                                                                        placeholder="0"
                                                                                        className={`w-full px-1 py-1 bg-white dark:bg-zinc-950 border-2 rounded-xl text-base font-black text-center outline-none transition-all ${hasValue ? 'border-primary/20 text-primary' : 'border-zinc-100 dark:border-zinc-800 text-zinc-400'}`} 
                                                                                    />
                                                                                </div>
                                                                            </div>
                                                                        );
                                                                    })}
                                                                </div>

                                                                <div className="space-y-4">
                                                                    <div className="flex items-center justify-between px-1">
                                                                        <div className="flex items-center gap-2">
                                                                            <Star className="h-4 w-4 text-zinc-400" />
                                                                            <p className="text-[10px] font-black uppercase tracking-widest text-zinc-400">
                                                                                GRADES IN O2 EXAMINATIONS FOR SUBJECTS OF CHOICE AT O LEVEL
                                                                            </p>
                                                                        </div>
                                                                        <button 
                                                                            type="button" 
                                                                            onClick={addO2Subject}
                                                                            className="group flex items-center gap-2 px-5 py-2.5 bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 rounded-xl text-[10px] font-black uppercase tracking-widest hover:scale-105 active:scale-95 transition-all shadow-lg shadow-zinc-200 dark:shadow-none"
                                                                        >
                                                                            <Plus className="h-3.5 w-3.5 group-hover:rotate-90 transition-transform duration-300" />
                                                                            Add Subject
                                                                        </button>
                                                                    </div>
                                                                    <div className="overflow-hidden border border-zinc-100 dark:border-zinc-900 rounded-3xl bg-zinc-50/50 dark:bg-zinc-900/30">
                                                                        <table className="w-full text-left border-collapse">
                                                                            <thead>
                                                                                <tr className="bg-zinc-100/50 dark:bg-zinc-900/50 border-b border-zinc-200/50 dark:border-zinc-800/50">
                                                                                    <th className="px-6 py-4 text-[10px] font-black uppercase tracking-widest text-zinc-500">SUBJECTS</th>
                                                                                    <th className="px-6 py-4 text-[10px] font-black uppercase tracking-widest text-zinc-500 text-center border-l border-zinc-200/50 dark:border-zinc-800/50">SUBJECT CODES</th>
                                                                                    <th className="px-6 py-4 text-[10px] font-black uppercase tracking-widest text-zinc-500 text-center border-l border-zinc-200/50 dark:border-zinc-800/50">GRADES</th>
                                                                                    <th className="w-14"></th>
                                                                                </tr>
                                                                            </thead>
                                                                            <tbody className="divide-y divide-zinc-200/30 dark:divide-zinc-800/30">
                                                                                {formData.o2SubjectsDetails.map((row) => (
                                                                                    <tr key={row.id} className="group/row transition-colors hover:bg-white dark:hover:bg-zinc-900/50">
                                                                                        <td className="px-3 py-2">
                                                                                            <input 
                                                                                                type="text" 
                                                                                                value={row.subject} 
                                                                                                onChange={(e) => handleO2SubjectChange(row.id, 'subject', e.target.value)}
                                                                                                placeholder="SUBJECT NAME"
                                                                                                className="w-full px-4 py-2.5 text-xs font-black uppercase bg-transparent outline-none focus:bg-primary/5 rounded-xl transition-all placeholder:text-zinc-300 dark:placeholder:text-zinc-700" 
                                                                                            />
                                                                                        </td>
                                                                                        <td className="px-3 py-2 border-l border-zinc-200/30 dark:border-zinc-800/30">
                                                                                            <input 
                                                                                                type="text" 
                                                                                                value={row.subjectCode || ""} 
                                                                                                onChange={(e) => handleO2SubjectChange(row.id, 'subjectCode', e.target.value)}
                                                                                                placeholder="CODE"
                                                                                                className="w-full px-4 py-2.5 text-xs font-black uppercase bg-transparent text-center outline-none focus:bg-primary/5 rounded-xl transition-all placeholder:text-zinc-300 dark:placeholder:text-zinc-700" 
                                                                                            />
                                                                                        </td>
                                                                                        <td className="px-3 py-2 border-l border-zinc-200/30 dark:border-zinc-800/30">
                                                                                            <input 
                                                                                                type="text" 
                                                                                                value={row.mockGrade} 
                                                                                                onChange={(e) => handleO2SubjectChange(row.id, 'mockGrade', e.target.value)}
                                                                                                placeholder="GRADE"
                                                                                                className="w-full px-4 py-2.5 text-xs font-black uppercase bg-transparent text-center outline-none focus:bg-primary/5 rounded-xl transition-all placeholder:text-zinc-300 dark:placeholder:text-zinc-700" 
                                                                                            />
                                                                                        </td>
                                                                                        <td className="px-3 py-2 text-center">
                                                                                            <button 
                                                                                                type="button" 
                                                                                                onClick={() => removeO2Subject(row.id)}
                                                                                                disabled={formData.o2SubjectsDetails.length === 1}
                                                                                                className="p-2.5 text-zinc-300 hover:text-red-500 disabled:opacity-0 transition-all hover:scale-110 active:scale-95"
                                                                                            >
                                                                                                <X className="h-5 w-5" />
                                                                                            </button>
                                                                                        </td>
                                                                                    </tr>
                                                                                ))}
                                                                            </tbody>
                                                                        </table>
                                                                    </div>
                                                                </div>
                                                            </div>
                                                        </div>
                                                    ) : (
                                                        <>
                                                            <div className="mb-12">
                                                                <div className="flex items-center gap-2 mb-6 px-1">
                                                                    <BookText className="h-4 w-4 text-zinc-400" />
                                                                    <p className="text-[10px] font-black uppercase tracking-widest text-zinc-400">
                                                                        GCE O LEVEL RESULT SUMMARY
                                                                    </p>
                                                                </div>
                                                                <div className="grid grid-cols-2 md:grid-cols-6 gap-6">
                                                                    {[
                                                                        { id: 'astar', label: 'A*s', color: 'from-amber-400 to-orange-500' },
                                                                        { id: 'a', label: 'As', color: 'from-emerald-400 to-teal-600' },
                                                                        { id: 'b', label: 'Bs', color: 'from-blue-400 to-indigo-600' },
                                                                        { id: 'c', label: 'Cs', color: 'from-zinc-400 to-zinc-600' },
                                                                        { id: 'd', label: 'Ds', color: 'from-zinc-300 to-zinc-500' },
                                                                        { id: 'e', label: 'Es', color: 'from-zinc-200 to-zinc-400' },
                                                                    ].map(item => {
                                                                        const val = (formData.oLevelResultCounts as any)[item.id];
                                                                        const hasValue = val && val !== "0" && val !== "";
                                                                        return (
                                                                            <div key={item.id} className="relative group/grade">
                                                                                {hasValue && <div className={`absolute -inset-0.5 bg-gradient-to-br ${item.color} rounded-2xl blur opacity-20 group-hover/grade:opacity-40 transition-opacity`} />}
                                                                                <div className={`relative bg-zinc-50 dark:bg-zinc-900/50 p-4 rounded-2xl border-2 transition-all duration-300 ${hasValue ? 'border-zinc-200 dark:border-zinc-800' : 'border-transparent'}`}>
                                                                                    <label className="block text-[10px] font-black uppercase tracking-widest text-zinc-400 mb-2 text-center">{item.label}</label>
                                                                                    <input 
                                                                                        type="text" 
                                                                                        value={val || ""}
                                                                                        onChange={(e) => handleOLevelResultChange(item.id, e.target.value)}
                                                                                        placeholder="0"
                                                                                        className={`w-full px-1 py-1 bg-white dark:bg-zinc-950 border-2 rounded-xl text-base font-black text-center outline-none transition-all ${hasValue ? 'border-primary/20 text-primary' : 'border-zinc-100 dark:border-zinc-800 text-zinc-400'}`} 
                                                                                    />
                                                                                </div>
                                                                            </div>
                                                                        );
                                                                    })}
                                                                </div>
                                                            </div>

                                                            <div className="space-y-6">
                                                                <div className="flex items-center justify-between px-1">
                                                                    <div className="flex items-center gap-2">
                                                                        <Star className="h-4 w-4 text-zinc-400" />
                                                                        <p className="text-[10px] font-black uppercase tracking-widest text-zinc-400">
                                                                            SUBJECTS STUDIED AT O LEVEL
                                                                        </p>
                                                                    </div>
                                                                    <button 
                                                                        type="button" 
                                                                        onClick={addOLevelSubject}
                                                                        className="group flex items-center gap-2 px-5 py-2.5 bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 rounded-xl text-[10px] font-black uppercase tracking-widest hover:scale-105 active:scale-95 transition-all shadow-lg shadow-zinc-200 dark:shadow-none"
                                                                    >
                                                                        <Plus className="h-3.5 w-3.5 group-hover:rotate-90 transition-transform duration-300" />
                                                                        Add Subject
                                                                    </button>
                                                                </div>
                                                                <div className="overflow-hidden border border-zinc-100 dark:border-zinc-900 rounded-3xl bg-zinc-50/50 dark:bg-zinc-900/30">
                                                                    <table className="w-full text-left border-collapse">
                                                                        <thead>
                                                                            <tr className="bg-zinc-100/50 dark:bg-zinc-900/50 border-b border-zinc-200/50 dark:border-zinc-800/50">
                                                                                <th className="px-6 py-4 text-[10px] font-black uppercase tracking-widest text-zinc-500">Subject Name</th>
                                                                                <th className="px-6 py-4 text-[10px] font-black uppercase tracking-widest text-zinc-500 text-center border-l border-zinc-200/50 dark:border-zinc-800/50">Mock Grade</th>
                                                                                <th className="px-6 py-4 text-[10px] font-black uppercase tracking-widest text-zinc-500 text-center border-l border-zinc-200/50 dark:border-zinc-800/50">CAIE Result</th>
                                                                                <th className="w-14"></th>
                                                                            </tr>
                                                                        </thead>
                                                                        <tbody className="divide-y divide-zinc-200/30 dark:divide-zinc-800/30">
                                                                            {formData.oLevelSubjectsDetails.map((row) => (
                                                                                <tr key={row.id} className="group/row transition-colors hover:bg-white dark:hover:bg-zinc-900/50">
                                                                                    <td className="px-3 py-2">
                                                                                        <input 
                                                                                            type="text" 
                                                                                            value={row.subject} 
                                                                                            onChange={(e) => handleOLevelSubjectChange(row.id, 'subject', e.target.value)}
                                                                                            placeholder="E.G. PHYSICS"
                                                                                            className="w-full px-4 py-2.5 text-xs font-black uppercase bg-transparent outline-none focus:bg-primary/5 rounded-xl transition-all placeholder:text-zinc-300 dark:placeholder:text-zinc-700" 
                                                                                        />
                                                                                    </td>
                                                                                    <td className="px-3 py-2 border-l border-zinc-200/30 dark:border-zinc-800/30">
                                                                                        <input 
                                                                                            type="text" 
                                                                                            value={row.mockGrade} 
                                                                                            onChange={(e) => handleOLevelSubjectChange(row.id, 'mockGrade', e.target.value)}
                                                                                            placeholder="A"
                                                                                            className="w-full px-4 py-2.5 text-xs font-black uppercase bg-transparent text-center outline-none focus:bg-primary/5 rounded-xl transition-all placeholder:text-zinc-300 dark:placeholder:text-zinc-700" 
                                                                                        />
                                                                                    </td>
                                                                                    <td className="px-3 py-2 border-l border-zinc-200/30 dark:border-zinc-800/30">
                                                                                        <input 
                                                                                            type="text" 
                                                                                            value={row.caieGrade} 
                                                                                            onChange={(e) => handleOLevelSubjectChange(row.id, 'caieGrade', e.target.value)}
                                                                                            placeholder="A*"
                                                                                            className="w-full px-4 py-2.5 text-xs font-black uppercase bg-transparent text-center outline-none focus:bg-primary/5 rounded-xl transition-all placeholder:text-zinc-300 dark:placeholder:text-zinc-700" 
                                                                                        />
                                                                                    </td>
                                                                                    <td className="px-3 py-2 text-center">
                                                                                        <button 
                                                                                            type="button" 
                                                                                            onClick={() => removeOLevelSubject(row.id)}
                                                                                            disabled={formData.oLevelSubjectsDetails.length === 1}
                                                                                            className="p-2.5 text-zinc-300 hover:text-red-500 disabled:opacity-0 transition-all hover:scale-110 active:scale-95"
                                                                                        >
                                                                                            <X className="h-5 w-5" />
                                                                                        </button>
                                                                                    </td>
                                                                                </tr>
                                                                            ))}
                                                                        </tbody>
                                                                    </table>
                                                                </div>
                                                            </div>
                                                        </>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                    )}


                                    {/* Discipline Dropdown (Conditional) */}
                                    {formData.admissionLevel && (['VI', 'VII', 'VIII', 'IX', 'X', 'O-I', 'O-II', 'O-III', 'SR-I', 'SR-II', 'SR-III'].includes(formData.admissionLevel)) && (
                                        <div className="md:col-span-2 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 animate-in slide-in-from-top-2 duration-300">
                                            <div className="flex flex-col md:flex-row md:items-center gap-4">
                                                <div className="flex-shrink-0 flex items-center justify-between w-full md:w-auto gap-4">
                                                    <div className="flex items-center gap-2">
                                                        <div className="w-1.5 h-8 bg-primary rounded-full" />
                                                        <label className="text-sm font-bold text-zinc-600 dark:text-zinc-400 uppercase tracking-tight">Academic Discipline</label>
                                                    </div>
                                                    <div className="flex items-center gap-1.5 bg-white dark:bg-zinc-950 px-2 py-1 rounded-lg border border-zinc-200 dark:border-zinc-800">
                                                        <input 
                                                            type="checkbox" 
                                                            name="isDisciplineNA" 
                                                            id="na-discipline" 
                                                            checked={formData.isDisciplineNA} 
                                                            onChange={handleInputChange} 
                                                            className="h-3.5 w-3.5 text-primary rounded" 
                                                        />
                                                        <label htmlFor="na-discipline" className="text-[10px] font-bold uppercase text-zinc-400 cursor-pointer">N/A</label>
                                                    </div>
                                                </div>
                                                <div className={`flex-1 ${formData.isDisciplineNA ? 'opacity-50' : ''}`}>
                                                    <select 
                                                        name="discipline" 
                                                        value={formData.discipline || ""} 
                                                        onChange={handleInputChange}
                                                        disabled={formData.isDisciplineNA}
                                                        className="w-full px-4 py-2 bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-lg text-sm font-medium focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none disabled:cursor-not-allowed"
                                                    >
                                                        <option value="">Select Discipline (Optional)...</option>
                                                        <option value="Biology">Biology</option>
                                                        <option value="Computer">Computer</option>
                                                        <option value="Pre-Engineering">Pre-Engineering</option>
                                                        <option value="Pre-Medical">Pre-Medical</option>
                                                        <option value="Commerce">Commerce</option>
                                                    </select>
                                                </div>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </section>

                        </div>
                    )}

                    {/* -- PAGE 2: MAILING & CONTACTS & SIGNATURES -- */}
                    {currentStep === 2 && (
                        <div className="space-y-8 animate-in fade-in duration-300">

                            <section>
                                <div className="border-b border-zinc-200 dark:border-zinc-800 pb-3 mb-5">
                                    <h3 className="text-base font-black text-zinc-900 dark:text-zinc-100 uppercase tracking-tight">4. Mailing Address</h3>
                                </div>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                    <div className="md:col-span-2">
                                        <label className="block text-[10px] font-black uppercase tracking-widest text-zinc-500 dark:text-zinc-400 mb-1.5">House / Apartment Name and No.</label>
                                        <input type="text" name="houseNo" value={formData.houseNo || ""} onChange={handleInputChange} className="w-full px-3 py-2 border border-zinc-300 dark:border-zinc-700 rounded-lg outline-none focus:border-primary focus:ring-1 focus:ring-primary uppercase text-sm font-medium" />
                                    </div>
                                    <div>
                                        <label className="block text-[10px] font-black uppercase tracking-widest text-zinc-500 dark:text-zinc-400 mb-1.5">Area and Block # (If any)</label>
                                        <input type="text" name="areaBlock" value={formData.areaBlock || ""} onChange={handleInputChange} className="w-full px-3 py-2 border border-zinc-300 dark:border-zinc-700 rounded-lg uppercase text-sm font-medium" />
                                    </div>
                                    <div className="grid grid-cols-2 gap-4">
                                        <div><label className="block text-[10px] font-black uppercase tracking-widest text-zinc-500 dark:text-zinc-400 mb-1.5">City</label><input type="text" name="city" value={formData.city || ""} onChange={handleInputChange} className="w-full px-3 py-2 border border-zinc-300 dark:border-zinc-700 rounded-lg uppercase text-sm font-medium" /></div>
                                        <div>
                                            <div className="flex items-center justify-between mb-1.5">
                                                <label className="block text-[10px] font-black uppercase tracking-widest text-zinc-500 dark:text-zinc-400">Postal Code</label>
                                                <div className="flex items-center gap-1.5">
                                                    <input 
                                                        type="checkbox" 
                                                        name="isPostalCodeNA" 
                                                        id="na-postal-code" 
                                                        checked={formData.isPostalCodeNA} 
                                                        onChange={handleInputChange} 
                                                        className="h-3.5 w-3.5 text-primary rounded" 
                                                    />
                                                    <label htmlFor="na-postal-code" className="text-[10px] font-bold uppercase text-zinc-400 cursor-pointer">N/A</label>
                                                </div>
                                            </div>
                                            <input 
                                                type="text" 
                                                name="postalCode" 
                                                value={formData.isPostalCodeNA ? "N/A" : (formData.postalCode || "")} 
                                                onChange={handleInputChange} 
                                                disabled={formData.isPostalCodeNA}
                                                className={`w-full px-3 py-2 border border-zinc-300 dark:border-zinc-700 rounded-lg text-sm font-medium outline-none focus:border-primary focus:ring-1 focus:ring-primary ${formData.isPostalCodeNA ? 'opacity-50 cursor-not-allowed' : ''}`} 
                                            />
                                        </div>
                                    </div>
                                    <div className="grid grid-cols-2 gap-4">
                                        <div><label className="block text-[10px] font-black uppercase tracking-widest text-zinc-500 dark:text-zinc-400 mb-1.5">Province</label><input type="text" name="province" value={formData.province || ""} onChange={handleInputChange} className="w-full px-3 py-2 border border-zinc-300 dark:border-zinc-700 rounded-lg uppercase text-sm font-medium" /></div>
                                        <div><label className="block text-[10px] font-black uppercase tracking-widest text-zinc-500 dark:text-zinc-400 mb-1.5">Country</label><input type="text" name="country" value={formData.country || ""} onChange={handleInputChange} className="w-full px-3 py-2 border border-zinc-300 dark:border-zinc-700 rounded-lg uppercase text-sm font-medium" /></div>
                                    </div>
                                    <div>
                                        <div className="flex items-center justify-between mb-1.5">
                                            <label className="block text-[10px] font-black uppercase tracking-widest text-zinc-500 dark:text-zinc-400">Home Phone #</label>
                                            <div className="flex items-center gap-1.5">
                                                <input 
                                                    type="checkbox" 
                                                    name="isHomePhoneNA" 
                                                    id="na-home-phone" 
                                                    checked={formData.isHomePhoneNA} 
                                                    onChange={handleInputChange} 
                                                    className="h-3.5 w-3.5 text-primary rounded" 
                                                />
                                                <label htmlFor="na-home-phone" className="text-[10px] font-bold uppercase text-zinc-400 cursor-pointer">N/A</label>
                                            </div>
                                        </div>
                                        <div className={`flex border border-zinc-300 dark:border-zinc-700 rounded-lg focus-within:ring-2 focus-within:ring-primary/20 focus-within:border-primary ${formData.isHomePhoneNA ? 'opacity-50' : ''}`}>
                                            <input type="text" name="homePhoneCountryCode" value={formData.homePhoneCountryCode || ""} onChange={handleInputChange} placeholder="021" disabled={formData.isHomePhoneNA} className="w-16 px-2 py-2 border-0 rounded-l-lg bg-zinc-50 dark:bg-zinc-900 outline-none text-sm disabled:cursor-not-allowed" />
                                            <input type="text" name="homePhone" value={formData.isHomePhoneNA ? "N/A" : (formData.homePhone || "")} onChange={handleInputChange} disabled={formData.isHomePhoneNA} className="flex-1 min-w-0 px-3 py-2 border-0 rounded-r-lg outline-none disabled:cursor-not-allowed shadow-inner" />
                                        </div>
                                    </div>
                                </div>
                            </section>

                            <section>
                                <div className="border-b border-zinc-200 dark:border-zinc-800 pb-3 mb-5 mt-8">
                                    <h3 className="text-base font-black text-zinc-900 dark:text-zinc-100 uppercase tracking-tight">Contact Details Matrix</h3>
                                </div>
                                <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 overflow-hidden bg-white dark:bg-zinc-950 shadow-sm">
                                    <table className="w-full text-sm text-left">
                                        <thead className="text-[10px] text-zinc-500 dark:text-zinc-400 uppercase bg-zinc-50 dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800">
                                            <tr>
                                                <th className="px-4 py-3 font-black tracking-widest">Contact Person</th>
                                                <th className="px-4 py-3 font-black tracking-widest w-1/4">Cellular Phone #</th>
                                                <th className="px-4 py-3 font-black tracking-widest w-1/3">E-mail Address</th>
                                                <th className="px-4 py-3 font-black tracking-widest w-1/5">Fax #</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            <tr className="border-b border-zinc-100">
                                                <td className="px-4 py-3 font-black text-zinc-700 dark:text-zinc-300 uppercase text-[11px] tracking-tight">Candidate</td>
                                                <td className="px-2 py-2">
                                                    <div className={`flex border border-zinc-200 dark:border-zinc-800 rounded focus-within:ring-1 focus-within:ring-primary focus-within:border-primary ${formData.isCandidatePhoneNA ? 'opacity-50 bg-zinc-50' : ''}`}>
                                                        <span className="flex items-center px-2 bg-zinc-50 dark:bg-zinc-900 border-r border-zinc-200 dark:border-zinc-800 text-xs font-semibold text-zinc-500 whitespace-nowrap">+92</span>
                                                        <input type="text" name="candidatePhone" value={formData.isCandidatePhoneNA ? "N/A" : (formData.candidatePhone || "")} onChange={handleInputChange} disabled={formData.isCandidatePhoneNA} placeholder="3XXXXXXXXX" className="w-full px-2 py-1.5 border-0 rounded-r text-sm outline-none disabled:cursor-not-allowed" />
                                                    </div>
                                                    <div className="flex items-center gap-1.5 mt-1 ml-1">
                                                        <input type="checkbox" name="isCandidatePhoneNA" id="na-cand-phone" checked={formData.isCandidatePhoneNA} onChange={handleInputChange} className="h-3 w-3 text-primary rounded" />
                                                        <label htmlFor="na-cand-phone" className="text-[9px] font-black uppercase text-zinc-400 cursor-pointer">Mark N/A</label>
                                                    </div>
                                                </td>
                                                <td className="px-2 py-2">
                                                    <input type="email" name="candidateEmail" value={formData.isCandidateEmailNA ? "N/A" : (formData.candidateEmail || "")} onChange={handleInputChange} disabled={formData.isCandidateEmailNA} className={`w-full px-2 py-1.5 border border-zinc-200 dark:border-zinc-800 focus:border-primary rounded text-sm outline-none disabled:cursor-not-allowed ${formData.isCandidateEmailNA ? 'opacity-50 bg-zinc-50' : ''}`} />
                                                    <div className="flex items-center gap-1.5 mt-1 ml-1">
                                                        <input type="checkbox" name="isCandidateEmailNA" id="na-cand-email" checked={formData.isCandidateEmailNA} onChange={handleInputChange} className="h-3 w-3 text-primary rounded" />
                                                        <label htmlFor="na-cand-email" className="text-[9px] font-black uppercase text-zinc-400 cursor-pointer">Mark N/A</label>
                                                    </div>
                                                </td>
                                                <td className="px-2 py-2"><input type="text" disabled className="w-full px-2 py-1.5 bg-zinc-50 dark:bg-zinc-900 text-zinc-400 rounded text-sm cursor-not-allowed text-center" placeholder="N/A" /></td>
                                            </tr>
                                            <tr className="border-b border-zinc-100">
                                                <td className="px-4 py-3 align-top">
                                                    <div className="flex flex-col gap-1.5">
                                                        <span className="font-black text-zinc-700 dark:text-zinc-300 uppercase text-[11px] tracking-tight">Father</span>
                                                    </div>
                                                </td>
                                                <td className="px-2 py-2">
                                                    <div className="flex flex-col gap-2">
                                                        <div className={`flex border border-zinc-200 dark:border-zinc-800 rounded focus-within:ring-1 focus-within:ring-primary focus-within:border-primary ${formData.isFatherPhoneNA ? 'opacity-50 bg-zinc-50' : ''}`}>
                                                            {formData.isFatherPhoneForeign ? (
                                                                <CountryCodeSelect
                                                                    value={formData.fatherPrimaryPhoneCountryCode || ""}
                                                                    onChange={(code) => setFormData(prev => ({ ...prev, fatherPrimaryPhoneCountryCode: code }))}
                                                                    className="w-14 px-1 bg-zinc-50 dark:bg-zinc-900 border-r border-zinc-200 dark:border-zinc-800 text-xs font-semibold text-zinc-500 outline-none"
                                                                />
                                                            ) : (
                                                                <span className="flex items-center px-2 bg-zinc-50 dark:bg-zinc-900 border-r border-zinc-200 dark:border-zinc-800 text-xs font-semibold text-zinc-500 whitespace-nowrap">+92</span>
                                                            )}
                                                            <input type="text" name="fatherPhone" value={formData.isFatherPhoneNA ? "N/A" : (formData.fatherPhone || "")} onChange={handleInputChange} disabled={formData.isFatherPhoneNA} placeholder={formData.isFatherPhoneForeign ? "Foreign Number" : "3XXXXXXXXX"} className="w-full px-2 py-1.5 border-0 rounded-r text-sm outline-none disabled:cursor-not-allowed" />
                                                        </div>
                                                        <div className="flex items-center justify-between">
                                                            <div className="flex items-center gap-3">
                                                                <div className="flex items-center gap-1.5">
                                                                    <input type="checkbox" name="isFatherPhoneForeign" id="fatherPhoneForeign" checked={formData.isFatherPhoneForeign} onChange={handleInputChange} className="h-3 w-3 text-primary rounded" />
                                                                    <label htmlFor="fatherPhoneForeign" className="text-[9px] font-black uppercase text-zinc-400 cursor-pointer">Foreign</label>
                                                                </div>
                                                                <div className="flex items-center gap-2">
                                                                    <input type="checkbox" name="isFatherWhatsapp" id="wa-father" checked={formData.isFatherWhatsapp} onChange={handleInputChange} disabled={formData.isFatherPhoneNA} className="h-3.5 w-3.5 text-emerald-600 rounded disabled:opacity-50" />
                                                                    <label htmlFor="wa-father" className={`text-[10px] uppercase font-bold text-emerald-700 flex items-center gap-1 ${formData.isFatherPhoneNA ? 'opacity-50' : ''}`}><span className="w-1.5 h-1.5 bg-emerald-500 rounded-full animate-pulse"></span> WhatsApp</label>
                                                                </div>
                                                            </div>
                                                            <div className="flex items-center gap-1.5 mr-2">
                                                                <input type="checkbox" name="isFatherPhoneNA" id="na-father-phone" checked={formData.isFatherPhoneNA} onChange={handleInputChange} className="h-3 w-3 text-primary rounded" />
                                                                <label htmlFor="na-father-phone" className="text-[9px] font-black uppercase text-zinc-400 cursor-pointer">N/A</label>
                                                            </div>
                                                        </div>
                                                        {!formData.isFatherWhatsapp && !formData.isFatherPhoneNA && (
                                                            <div className="flex border border-emerald-200 rounded animate-in slide-in-from-top-1 duration-200">
                                                                <span className="flex items-center px-2 bg-emerald-50 border-r border-emerald-200 text-xs font-semibold text-emerald-700">+92</span>
                                                                <input type="text" name="fatherWhatsapp" value={formData.isFatherPhoneNA ? "N/A" : (formData.fatherWhatsapp || "")} onChange={handleInputChange} placeholder="WA Number" className="w-full px-2 py-1.5 border-0 rounded-r text-sm outline-none bg-emerald-50/30" />
                                                            </div>
                                                        )}
                                                        {/* Father Additional Phones */}
                                                        <div className="mt-2 space-y-2">
                                                            {formData.fatherAdditionalPhones.map((phone) => (
                                                                <div key={phone.id} className="flex gap-1 animate-in slide-in-from-right-2 duration-200">
                                                                    <input 
                                                                        type="text" 
                                                                        value={phone.label} 
                                                                        onChange={(e) => handleAdditionalPhoneChange('father', phone.id, 'label', e.target.value)}
                                                                        placeholder="LABEL"
                                                                        className="w-16 px-1 py-1 text-[9px] font-black border border-zinc-200 dark:border-zinc-800 rounded uppercase outline-none focus:border-primary"
                                                                    />
                                                                    <div className="flex flex-1 border border-zinc-200 dark:border-zinc-800 rounded overflow-hidden">
                                                                        <span className="flex items-center px-1 bg-zinc-50 dark:bg-zinc-900 border-r border-zinc-200 dark:border-zinc-800 text-[9px] font-semibold text-zinc-500">+92</span>
                                                                        <input 
                                                                            type="text" 
                                                                            value={phone.number} 
                                                                            onChange={(e) => handleAdditionalPhoneChange('father', phone.id, 'number', e.target.value)}
                                                                            placeholder="Number"
                                                                            className="w-full px-2 py-1 text-xs outline-none"
                                                                        />
                                                                        <button 
                                                                            type="button" 
                                                                            onClick={() => removeAdditionalPhone('father', phone.id)}
                                                                            className="px-1.5 bg-zinc-50 hover:bg-red-50 hover:text-red-500 border-l border-zinc-200 transition-colors"
                                                                        >
                                                                            <X className="h-3 w-3" />
                                                                        </button>
                                                                    </div>
                                                                </div>
                                                            ))}
                                                            <button 
                                                                type="button" 
                                                                onClick={() => addAdditionalPhone('father')}
                                                                disabled={formData.fatherAdditionalPhones.length >= 10}
                                                                className="text-[9px] font-black text-primary hover:text-primary/80 uppercase tracking-widest flex items-center gap-1 transition-colors mt-1 disabled:opacity-30 disabled:cursor-not-allowed"
                                                            >
                                                                <Plus className="h-2.5 w-2.5" /> Additional Number
                                                            </button>
                                                         </div>
                                                    </div>
                                                </td>
                                                <td className="px-2 py-2">
                                                    <input type="email" name="fatherEmail" value={formData.isFatherEmailNA ? "N/A" : (formData.fatherEmail || "")} onChange={handleInputChange} disabled={formData.isFatherEmailNA} className={`w-full px-2 py-1.5 border border-zinc-200 dark:border-zinc-800 focus:border-primary rounded text-sm outline-none disabled:cursor-not-allowed ${formData.isFatherEmailNA ? 'opacity-50 bg-zinc-50' : ''}`} />
                                                    <div className="flex items-center gap-1.5 mt-1 ml-1">
                                                        <input type="checkbox" name="isFatherEmailNA" id="na-father-email" checked={formData.isFatherEmailNA} onChange={handleInputChange} className="h-3 w-3 text-primary rounded" />
                                                        <label htmlFor="na-father-email" className="text-[9px] font-black uppercase text-zinc-400 cursor-pointer">Mark N/A</label>
                                                    </div>
                                                </td>
                                                <td className="px-2 py-2">
                                                    <input type="text" name="fatherFax" value={formData.isFatherFaxNA ? "N/A" : (formData.fatherFax || "")} onChange={handleInputChange} disabled={formData.isFatherFaxNA} className={`w-full px-2 py-1.5 border border-zinc-200 dark:border-zinc-800 focus:border-primary rounded text-sm outline-none disabled:cursor-not-allowed ${formData.isFatherFaxNA ? 'opacity-50 bg-zinc-50' : ''}`} />
                                                    <div className="flex items-center gap-1.5 mt-1 ml-1">
                                                        <input type="checkbox" name="isFatherFaxNA" id="na-father-fax" checked={formData.isFatherFaxNA} onChange={handleInputChange} className="h-3 w-3 text-primary rounded" />
                                                        <label htmlFor="na-father-fax" className="text-[9px] font-black uppercase text-zinc-400 cursor-pointer">Mark N/A</label>
                                                    </div>
                                                </td>
                                            </tr>
                                            <tr>
                                                <td className="px-4 py-3 align-top">
                                                    <div className="flex flex-col gap-1.5">
                                                        <span className="font-black text-zinc-700 dark:text-zinc-300 uppercase text-[11px] tracking-tight">Mother</span>
                                                    </div>
                                                </td>
                                                <td className="px-2 py-2">
                                                    <div className="flex flex-col gap-2">
                                                        <div className={`flex border border-zinc-200 dark:border-zinc-800 rounded focus-within:ring-1 focus-within:ring-primary focus-within:border-primary ${formData.isMotherPhoneNA ? 'opacity-50 bg-zinc-50' : ''}`}>
                                                            {formData.isMotherPhoneForeign ? (
                                                                <CountryCodeSelect
                                                                    value={formData.motherPrimaryPhoneCountryCode || ""}
                                                                    onChange={(code) => setFormData(prev => ({ ...prev, motherPrimaryPhoneCountryCode: code }))}
                                                                    className="w-14 px-1 bg-zinc-50 dark:bg-zinc-900 border-r border-zinc-200 dark:border-zinc-800 text-xs font-semibold text-zinc-500 outline-none"
                                                                />
                                                            ) : (
                                                                <span className="flex items-center px-2 bg-zinc-50 dark:bg-zinc-900 border-r border-zinc-200 dark:border-zinc-800 text-xs font-semibold text-zinc-500 whitespace-nowrap">+92</span>
                                                            )}
                                                            <input type="text" name="motherPhone" value={formData.isMotherPhoneNA ? "N/A" : (formData.motherPhone || "")} onChange={handleInputChange} disabled={formData.isMotherPhoneNA} placeholder={formData.isMotherPhoneForeign ? "Foreign Number" : "3XXXXXXXXX"} className="w-full px-2 py-1.5 border-0 rounded-r text-sm outline-none disabled:cursor-not-allowed" />
                                                        </div>
                                                        <div className="flex items-center justify-between">
                                                            <div className="flex items-center gap-3">
                                                                <div className="flex items-center gap-1.5">
                                                                    <input type="checkbox" name="isMotherPhoneForeign" id="motherPhoneForeign" checked={formData.isMotherPhoneForeign} onChange={handleInputChange} className="h-3 w-3 text-primary rounded" />
                                                                    <label htmlFor="motherPhoneForeign" className="text-[9px] font-black uppercase text-zinc-400 cursor-pointer">Foreign</label>
                                                                </div>
                                                                <div className="flex items-center gap-2">
                                                                    <input type="checkbox" name="isMotherWhatsapp" id="wa-mother" checked={formData.isMotherWhatsapp} onChange={handleInputChange} disabled={formData.isMotherPhoneNA} className="h-3.5 w-3.5 text-emerald-600 rounded disabled:opacity-50" />
                                                                    <label htmlFor="wa-mother" className={`text-[10px] uppercase font-bold text-emerald-700 flex items-center gap-1 ${formData.isMotherPhoneNA ? 'opacity-50' : ''}`}><span className="w-1.5 h-1.5 bg-emerald-500 rounded-full animate-pulse"></span> WhatsApp</label>
                                                                </div>
                                                            </div>
                                                            <div className="flex items-center gap-1.5 mr-2">
                                                                <input type="checkbox" name="isMotherPhoneNA" id="na-mother-phone" checked={formData.isMotherPhoneNA} onChange={handleInputChange} className="h-3 w-3 text-primary rounded" />
                                                                <label htmlFor="na-mother-phone" className="text-[9px] font-black uppercase text-zinc-400 cursor-pointer">N/A</label>
                                                            </div>
                                                        </div>
                                                        {!formData.isMotherWhatsapp && !formData.isMotherPhoneNA && (
                                                            <div className="flex border border-emerald-200 rounded animate-in slide-in-from-top-1 duration-200">
                                                                <span className="flex items-center px-2 bg-emerald-50 border-r border-emerald-200 text-xs font-semibold text-emerald-700">+92</span>
                                                                <input type="text" name="motherWhatsapp" value={formData.isMotherPhoneNA ? "N/A" : (formData.motherWhatsapp || "")} onChange={handleInputChange} placeholder="WA Number" className="w-full px-2 py-1.5 border-0 rounded-r text-sm outline-none bg-emerald-50/30" />
                                                            </div>
                                                        )}

                                                        {/* Mother Additional Phones */}
                                                        <div className="mt-2 space-y-2">
                                                            {formData.motherAdditionalPhones.map((phone) => (
                                                                <div key={phone.id} className="flex gap-1 animate-in slide-in-from-right-2 duration-200">
                                                                    <input 
                                                                        type="text" 
                                                                        value={phone.label} 
                                                                        onChange={(e) => handleAdditionalPhoneChange('mother', phone.id, 'label', e.target.value)}
                                                                        placeholder="LABEL"
                                                                        className="w-16 px-1 py-1 text-[9px] font-black border border-zinc-200 dark:border-zinc-800 rounded uppercase outline-none focus:border-primary"
                                                                    />
                                                                    <div className="flex flex-1 border border-zinc-200 dark:border-zinc-800 rounded overflow-hidden">
                                                                        <span className="flex items-center px-1 bg-zinc-50 dark:bg-zinc-900 border-r border-zinc-200 dark:border-zinc-800 text-[9px] font-semibold text-zinc-500">+92</span>
                                                                        <input 
                                                                            type="text" 
                                                                            value={phone.number} 
                                                                            onChange={(e) => handleAdditionalPhoneChange('mother', phone.id, 'number', e.target.value)}
                                                                            placeholder="Number"
                                                                            className="w-full px-2 py-1 text-xs outline-none"
                                                                        />
                                                                        <button 
                                                                            type="button" 
                                                                            onClick={() => removeAdditionalPhone('mother', phone.id)}
                                                                            className="px-1.5 bg-zinc-50 hover:bg-red-50 hover:text-red-500 border-l border-zinc-200 transition-colors"
                                                                        >
                                                                            <X className="h-3 w-3" />
                                                                        </button>
                                                                    </div>
                                                                </div>
                                                            ))}
                                                            <button 
                                                                type="button" 
                                                                onClick={() => addAdditionalPhone('mother')}
                                                                disabled={formData.motherAdditionalPhones.length >= 10}
                                                                className="text-[9px] font-black text-primary hover:text-primary/80 uppercase tracking-widest flex items-center gap-1 transition-colors mt-1 disabled:opacity-30 disabled:cursor-not-allowed"
                                                            >
                                                                <Plus className="h-2.5 w-2.5" /> Additional Number
                                                            </button>
                                                        </div>
                                                    </div>
                                                </td>
                                                <td className="px-2 py-2">
                                                    <input type="email" name="motherEmail" value={formData.isMotherEmailNA ? "N/A" : (formData.motherEmail || "")} onChange={handleInputChange} disabled={formData.isMotherEmailNA} className={`w-full px-2 py-1.5 border border-zinc-200 dark:border-zinc-800 focus:border-primary rounded text-sm outline-none disabled:cursor-not-allowed ${formData.isMotherEmailNA ? 'opacity-50 bg-zinc-50' : ''}`} />
                                                    <div className="flex items-center gap-1.5 mt-1 ml-1">
                                                        <input type="checkbox" name="isMotherEmailNA" id="na-mother-email" checked={formData.isMotherEmailNA} onChange={handleInputChange} className="h-3 w-3 text-primary rounded" />
                                                        <label htmlFor="na-mother-email" className="text-[9px] font-black uppercase text-zinc-400 cursor-pointer">Mark N/A</label>
                                                    </div>
                                                </td>
                                                <td className="px-2 py-2">
                                                    <input type="text" name="motherFax" value={formData.isMotherFaxNA ? "N/A" : (formData.motherFax || "")} onChange={handleInputChange} disabled={formData.isMotherFaxNA} className={`w-full px-2 py-1.5 border border-zinc-200 dark:border-zinc-800 focus:border-primary rounded text-sm outline-none disabled:cursor-not-allowed ${formData.isMotherFaxNA ? 'opacity-50 bg-zinc-50' : ''}`} />
                                                    <div className="flex items-center gap-1.5 mt-1 ml-1">
                                                        <input type="checkbox" name="isMotherFaxNA" id="na-mother-fax" checked={formData.isMotherFaxNA} onChange={handleInputChange} className="h-3 w-3 text-primary rounded" />
                                                        <label htmlFor="na-mother-fax" className="text-[9px] font-black uppercase text-zinc-400 cursor-pointer">Mark N/A</label>
                                                    </div>
                                                </td>
                                            </tr>
                                        </tbody>
                                    </table>
                                </div>
                            </section>

                            <section>
                                <div className="border-b border-zinc-200 dark:border-zinc-800 pb-3 mb-5 mt-8 flex items-center justify-between">
                                    <h3 className="text-base font-black text-zinc-900 dark:text-zinc-100 uppercase tracking-tight">Emergency Contact</h3>
                                    <div className="flex bg-zinc-100 dark:bg-zinc-800 p-1 rounded-xl border border-zinc-200 dark:border-zinc-700">
                                        {(['father', 'mother', 'other'] as const).map((type) => (
                                            <button
                                                key={type}
                                                type="button"
                                                onClick={() => handleEmergencyTypeChange(type)}
                                                className={`px-3 py-1 text-[10px] font-black uppercase tracking-wider rounded-lg transition-all ${
                                                    formData.emergencyContactType === type 
                                                    ? 'bg-white dark:bg-zinc-950 text-primary shadow-sm' 
                                                    : 'text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300'
                                                }`}
                                            >
                                                {type}
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                <div className="bg-red-50/50 dark:bg-red-950/10 p-4 sm:p-6 rounded-2xl border border-red-100 dark:border-red-900/30">
                                    {formData.emergencyContactType === 'other' ? (
                                        <div className="space-y-6 animate-in fade-in slide-in-from-top-1 duration-200">
                                            <div className="flex flex-col md:flex-row items-center gap-6">
                                                <div className="flex-[1.5] w-full">
                                                    <div className="flex items-center justify-between mb-1.5 ml-1">
                                                        <label className="block text-[11px] font-black uppercase tracking-wider text-red-900/40 dark:text-red-400/40">Contact Name</label>
                                                        <div className="flex items-center gap-1.5">
                                                            <input 
                                                                type="checkbox" 
                                                                name="isEmergencyContactNameNA" 
                                                                id="na-emergency-name" 
                                                                checked={formData.isEmergencyContactNameNA} 
                                                                onChange={handleInputChange} 
                                                                className="h-3 w-3 text-red-600 rounded" 
                                                            />
                                                            <label htmlFor="na-emergency-name" className="text-[10px] font-bold uppercase text-red-900/40 dark:text-red-400/40 cursor-pointer">N/A</label>
                                                        </div>
                                                    </div>
                                                    <input type="text" name="emergencyContactName" value={formData.emergencyContactName || ""} onChange={handleInputChange} disabled={formData.isEmergencyContactNameNA} placeholder="Full Name" className={`w-full px-4 py-3 bg-white dark:bg-zinc-950 border border-red-200 dark:border-red-900/20 rounded-xl text-sm focus:ring-2 focus:ring-red-500 outline-none shadow-sm disabled:cursor-not-allowed ${formData.isEmergencyContactNameNA ? 'opacity-50 bg-zinc-50' : ''}`} />
                                                </div>
                                                <div className="flex-[1.5] w-full">
                                                    <label className="block text-[11px] font-black uppercase tracking-wider text-red-900/40 dark:text-red-400/40 mb-1.5 ml-1">Contact Number (Primary)</label>
                                                    <div className={`flex border border-red-200 dark:border-red-900/20 rounded-xl focus-within:ring-2 focus-within:ring-red-500 bg-white dark:bg-zinc-950 overflow-hidden shadow-sm`}>
                                                        <CountryCodeSelect
                                                            value={formData.emergencyPrimaryPhoneCountryCode || ""}
                                                            onChange={(code) => setFormData(prev => ({ ...prev, emergencyPrimaryPhoneCountryCode: code }))}
                                                            className="w-16 px-3 py-3 bg-red-50/50 dark:bg-zinc-900 outline-none text-xs font-bold border-r border-red-100 dark:border-red-900/20"
                                                        />
                                                        <input type="text" name="emergencyContactPhone" value={formData.emergencyContactPhone || ""} onChange={handleInputChange} placeholder="Phone Number" className="flex-1 min-w-0 px-4 py-3 border-0 outline-none text-sm bg-transparent" />
                                                    </div>
                                                </div>
                                                <div className="flex-1 w-full">
                                                    <label className="block text-[11px] font-black uppercase tracking-wider text-red-900/40 dark:text-red-400/40 mb-1.5 ml-1">Relationship</label>
                                                    <input type="text" name="emergencyRelationship" value={formData.emergencyRelationship || ""} onChange={handleInputChange} placeholder="Relative / Guardian" className={`w-full px-4 py-3 bg-white dark:bg-zinc-950 border border-red-200 dark:border-red-900/20 rounded-xl text-sm focus:ring-2 focus:ring-red-500 outline-none shadow-sm`} />
                                                </div>
                                            </div>

                                            {/* Additional Numbers for Other */}
                                            {!formData.isEmergencyContactNameNA && (
                                                <div className="pl-1 space-y-4">
                                                    <div className="flex items-center justify-between">
                                                        <p className="text-[10px] font-black uppercase tracking-widest text-red-900/30 dark:text-red-400/30">Additional Contact Numbers</p>
                                                        <button 
                                                            type="button" 
                                                            onClick={() => addAdditionalPhone('emergency')}
                                                            className="text-[9px] font-black text-red-600 hover:text-red-700 uppercase tracking-widest flex items-center gap-1 transition-colors"
                                                        >
                                                            <Plus className="h-2.5 w-2.5" /> Add Number
                                                        </button>
                                                    </div>
                                                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                                                        {(formData.emergencyAdditionalPhones || []).map((phone) => (
                                                            <div key={phone.id} className="flex gap-1 animate-in slide-in-from-left-2 duration-200 group">
                                                                <input 
                                                                    type="text" 
                                                                    value={phone.label} 
                                                                    onChange={(e) => handleAdditionalPhoneChange('emergency', phone.id, 'label', e.target.value)}
                                                                    placeholder="LABEL"
                                                                    className="w-20 px-2 py-1.5 text-[10px] font-black border border-red-100 dark:border-red-900/20 rounded-lg bg-white/50 dark:bg-zinc-900/50 uppercase outline-none focus:border-red-400"
                                                                />
                                                                <div className="flex flex-1 border border-red-100 dark:border-red-900/20 rounded-lg overflow-hidden bg-white/50 dark:bg-zinc-900/50">
                                                                    <span className="flex items-center px-2 bg-red-50/50 dark:bg-zinc-800/50 border-r border-red-100 dark:border-red-900/20 text-[10px] font-semibold text-red-800/40">+92</span>
                                                                    <input 
                                                                        type="text" 
                                                                        value={phone.number} 
                                                                        onChange={(e) => handleAdditionalPhoneChange('emergency', phone.id, 'number', e.target.value)}
                                                                        placeholder="Number"
                                                                        className="w-full px-2 py-1.5 text-xs outline-none bg-transparent"
                                                                    />
                                                                    <button 
                                                                        type="button" 
                                                                        onClick={() => removeAdditionalPhone('emergency', phone.id)}
                                                                        className="px-2 bg-red-50/50 dark:bg-zinc-800/50 hover:bg-red-100 dark:hover:bg-red-900/50 text-red-400 hover:text-red-600 border-l border-red-100 dark:border-red-900/20 transition-colors"
                                                                    >
                                                                        <X className="h-3 w-3" />
                                                                    </button>
                                                                </div>
                                                            </div>
                                                        ))}
                                                    </div>

                                                    {/* Selection grid for 'Other' if additional phones exist */}
                                                    {(formData.emergencyAdditionalPhones || []).length > 0 && (
                                                        <div className="pt-4 border-t border-red-100 dark:border-red-900/20">
                                                            <p className="text-[10px] font-black uppercase tracking-widest text-red-900/30 dark:text-red-400/30 mb-3">Select Active Emergency Number (click to select)</p>
                                                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setFormData(prev => ({ ...prev, emergencyContactPhone: prev.emergencyContactPhone }))} // Already set by the input usually, but we keep it for consistency
                                                                    className={`flex flex-col items-start p-3 rounded-xl border transition-all text-left bg-white dark:bg-zinc-950 border-red-100 dark:border-red-900/30 text-red-900/60 dark:text-red-100/60 hover:border-red-300 pointer-events-none opacity-50`}
                                                                >
                                                                     <span className="text-[9px] font-black uppercase tracking-widest opacity-60 mb-1">Primary Number</span>
                                                                     <span className="text-sm font-mono font-bold italic">See Input Above</span>
                                                                </button>
                                                                {(formData.emergencyAdditionalPhones || []).map((phone) => (
                                                                    <button
                                                                        key={phone.id}
                                                                        type="button"
                                                                        onClick={() => setFormData(prev => ({ ...prev, emergencyContactPhone: phone.number }))}
                                                                        className={`flex flex-col items-start p-3 rounded-xl border transition-all text-left ${formData.emergencyContactPhone === phone.number 
                                                                            ? 'bg-red-600 text-white border-red-600 shadow-md shadow-red-200' 
                                                                            : 'bg-white dark:bg-zinc-950 border-red-100 dark:border-red-900/30 text-red-900/60 dark:text-red-100/60 hover:border-red-300'}`}
                                                                    >
                                                                        <span className="text-[9px] font-black uppercase tracking-widest opacity-60 mb-1">{phone.label || 'Additional'}</span>
                                                                        <span className="text-sm font-mono font-bold">{phone.number}</span>
                                                                    </button>
                                                                ))}
                                                            </div>
                                                        </div>
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                    ) : (
                                        <div className="space-y-4 animate-in fade-in duration-300">
                                            <div className="flex items-center justify-between">
                                                <div className="flex items-center gap-4">
                                                    <div className="h-12 w-12 rounded-xl bg-red-100 dark:bg-red-900/20 flex items-center justify-center">
                                                        <span className="text-xl font-black text-red-600 uppercase">
                                                            {formData.emergencyContactType === 'father' ? 'F' : 'M'}
                                                        </span>
                                                    </div>
                                                    <div>
                                                        <p className="text-xs font-black uppercase text-red-900/30 dark:text-red-400/30 tracking-widest">Linked Emergency Contact</p>
                                                        <h4 className="text-sm font-bold text-red-900/80 dark:text-red-100/80 uppercase">
                                                            {formData.emergencyContactType === 'father' ? 'Father' : 'Mother'}: {formData.emergencyContactName || 'No Name Provided'}
                                                        </h4>
                                                    </div>
                                                </div>
                                                <div className="text-right">
                                                    <p className="text-[10px] font-black uppercase text-red-900/30 dark:text-red-400/30 tracking-widest">Selected Emergency Number</p>
                                                    <p className="text-sm font-mono font-bold text-red-900/80 dark:text-red-100/80">{formData.emergencyContactPhone || 'No Phone Registered'}</p>
                                                </div>
                                            </div>

                                            {/* Number Selection Grid for Father/Mother */}
                                            <div className="mt-4 pt-4 border-t border-red-100 dark:border-red-900/20">
                                                <p className="text-[10px] font-black uppercase tracking-widest text-red-900/30 dark:text-red-400/30 mb-3">Select Active Emergency Number (click to select)</p>
                                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                                                    {/* Primary Option */}
                                                    <button
                                                        type="button"
                                                        onClick={() => setFormData(prev => ({ ...prev, emergencyContactPhone: formData.emergencyContactType === 'father' ? prev.fatherPhone : prev.motherPhone }))}
                                                        className={`flex flex-col items-start p-3 rounded-xl border transition-all text-left ${formData.emergencyContactPhone === (formData.emergencyContactType === 'father' ? formData.fatherPhone : formData.motherPhone) 
                                                            ? 'bg-red-600 text-white border-red-600 shadow-md shadow-red-200' 
                                                            : 'bg-white dark:bg-zinc-950 border-red-100 dark:border-red-900/30 text-red-900/60 dark:text-red-100/60 hover:border-red-300'}`}
                                                    >
                                                        <span className="text-[9px] font-black uppercase tracking-widest opacity-60 mb-1">Primary Number</span>
                                                        <span className="text-sm font-mono font-bold">{formData.emergencyContactType === 'father' ? formData.fatherPhone : formData.motherPhone}</span>
                                                    </button>

                                                    {/* Additional Options */}
                                                    {(formData.emergencyContactType === 'father' ? (formData.fatherAdditionalPhones || []) : (formData.motherAdditionalPhones || [])).map((phone) => (
                                                        <button
                                                            key={phone.id}
                                                            type="button"
                                                            onClick={() => setFormData(prev => ({ ...prev, emergencyContactPhone: phone.number }))}
                                                            className={`flex flex-col items-start p-3 rounded-xl border transition-all text-left ${formData.emergencyContactPhone === phone.number 
                                                                ? 'bg-red-600 text-white border-red-600 shadow-md shadow-red-200' 
                                                                : 'bg-white dark:bg-zinc-950 border-red-100 dark:border-red-900/30 text-red-900/60 dark:text-red-100/60 hover:border-red-300'}`}
                                                        >
                                                            <span className="text-[9px] font-black uppercase tracking-widest opacity-60 mb-1">{phone.label || 'Additional'}</span>
                                                            <span className="text-sm font-mono font-bold">{phone.number}</span>
                                                        </button>
                                                    ))}
                                                </div>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </section>

                            <section>
                                <div className="border-b border-zinc-200 dark:border-zinc-800 pb-3 mb-5 mt-10">
                                    <h3 className="text-base font-black text-zinc-900 dark:text-zinc-100 uppercase tracking-tight">Signatures</h3>
                                </div>
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
                                    <div className="flex flex-col">
                                        <div className="flex items-center justify-between mb-4">
                                            <span className="text-sm font-semibold text-zinc-700 dark:text-zinc-300">Signatory:</span>
                                            <select className="px-2 py-1 text-sm bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-md outline-none focus:ring-1 focus:ring-primary w-2/3">
                                                <option>Father</option>
                                                <option>Mother</option>
                                                <option>Guardian</option>
                                            </select>
                                        </div>
                                        <div className="flex-1 border border-zinc-200 dark:border-zinc-800 rounded-lg p-4 flex flex-col items-center justify-center bg-white dark:bg-zinc-950 h-32">
                                            <div className="flex-1 w-full border-b border-dashed border-zinc-300 dark:border-zinc-700 flex items-end justify-center pb-2">
                                                <span className="text-zinc-300 italic">Sign here</span>
                                            </div>
                                        </div>
                                    </div>
                                    <div className="flex flex-col justify-end pb-8">
                                        <input 
                                            type="text" 
                                            placeholder="Day (e.g. Monday)" 
                                            value=""
                                            readOnly
                                            className="h-10 border-b-2 border-dashed border-zinc-300 dark:border-zinc-700 bg-transparent mb-2 outline-none focus:border-primary text-center px-4" 
                                        />
                                        <span className="text-sm font-semibold text-zinc-600 dark:text-zinc-400 text-center uppercase tracking-wider">Day</span>
                                    </div>
                                    <div className="flex flex-col justify-end pb-8">
                                        <input 
                                            type="date" 
                                            value=""
                                            readOnly
                                            className="h-10 border-b-2 border-dashed border-zinc-300 dark:border-zinc-700 bg-transparent mb-2 outline-none focus:border-primary text-center px-4 text-sm" 
                                        />
                                        <span className="text-sm font-semibold text-zinc-600 dark:text-zinc-400 text-center uppercase tracking-wider">Date</span>
                                    </div>
                                </div>
                            </section>

                        </div>
                    )}

                    {/* -- PAGE 3: OFFICE USE ONLY -- */}
                    {currentStep === 3 && (
                        <div className="space-y-8 animate-in fade-in duration-300">

                            <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-center mb-6">
                                <h2 className="text-lg font-bold text-red-700 uppercase tracking-widest">For Office Use Only</h2>
                                <p className="text-sm text-red-600">Do not fill if you are a parent/candidate.</p>
                            </div>

                            <section className="bg-white dark:bg-zinc-950 border border-dashed border-zinc-300 dark:border-zinc-700 rounded-xl p-8 relative overflow-hidden">
                                {/* Watermark */}
                                <div className="absolute inset-0 flex items-center justify-center opacity-[0.03] select-none pointer-events-none">
                                    <span className="text-6xl font-black uppercase text-center transform -rotate-12">Office Use</span>
                                </div>

                                <div className="relative z-10 grid grid-cols-1 md:grid-cols-2 gap-x-12 gap-y-10">
                                    <div className="space-y-6">
                                        <div>
                                            <label className="block text-xs font-semibold text-zinc-500 dark:text-zinc-400 uppercase mb-2">Test Interview Allocation</label>
                                            <div className="flex gap-2">
                                                <input type="text" name="testDay" value={formData.testDay || ""} onChange={handleInputChange} placeholder="Day" className="w-1/3 px-3 py-2 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-lg text-sm" />
                                                <input type="date" name="testDate" value={formData.testDate || ""} onChange={handleInputChange} className="w-1/3 px-3 py-2 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-lg text-sm" />
                                                <input type="time" name="testTime" value={formData.testTime || ""} onChange={handleInputChange} className="w-1/3 px-3 py-2 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-lg text-sm" />
                                            </div>
                                        </div>
                                        <div>
                                            <label className="block text-xs font-semibold text-zinc-500 dark:text-zinc-400 uppercase mb-2">Test for Level / Class</label>
                                            <input type="text" name="testLevel" value={formData.testLevel || ""} onChange={handleInputChange} className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-lg text-sm" />
                                        </div>
                                    </div>

                                    <div className="space-y-8 flex flex-col justify-end">
                                        <div className="flex flex-col justify-end pt-2">
                                            <div className="h-10 border-b border-zinc-300 dark:border-zinc-700 bg-transparent mb-2 w-full max-w-[200px]" />
                                            <span className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 uppercase">Admission Registrar</span>
                                        </div>

                                        <div className="flex gap-8 items-end pt-2">
                                            <div className="flex-1">
                                                <div className="h-10 border-b border-zinc-300 dark:border-zinc-700 bg-transparent mb-2 w-full" />
                                                <span className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 uppercase">Issuing Authority</span>
                                            </div>
                                            <div className="flex-1">
                                                <div className="h-10 border-b border-zinc-300 dark:border-zinc-700 bg-transparent mb-2 w-full" />
                                                <span className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 uppercase">Date</span>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </section>

                            <RegistrationDocumentsSection
                                slots={docSlots}
                                onChange={setDocSlots}
                                showGuardian={showDocGuardian}
                                guardianRelationship={formData.emergencyRelationship}
                            />

                        </div>
                    )}

                </div>

                {/* Success / Error Banners */}

                {submitSuccess && (
                    <div className="mx-6 mb-0 mt-4 flex items-start gap-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl p-4 text-sm animate-in fade-in duration-300">
                        <CheckCircle className="h-5 w-5 text-emerald-600 flex-shrink-0 mt-0.5" />
                        <div className="flex-1">
                            <div className="flex items-center gap-2">
                                <p className="font-semibold">{isLegacyMode ? "Legacy student enrolled successfully!" : "Registration submitted successfully!"}</p>
                                {formData.flags.length > 0 && (
                                    <span className="flex items-center gap-1 px-2 py-0.5 bg-zinc-100 text-zinc-700 text-[10px] font-black uppercase tracking-widest rounded-md border border-zinc-200">
                                        Flagged ({formData.flags.length})
                                    </span>
                                )}
                            </div>
                            <p className="text-emerald-700 mt-0.5">
                                {isLegacyMode ? (
                                    <>Enrolled with C.C. # <span className="font-mono font-bold text-base">{submitSuccess.cc_number || submitSuccess.cc}</span> and G.R. # <span className="font-mono font-bold text-base">{submitSuccess.gr_number || "—"}</span>.</>
                                ) : (
                                    <>C.C. # assigned: <span className="font-mono font-bold text-base">{submitSuccess.gr_number || submitSuccess.cc_number}</span>. The student record is now <span className="font-medium">PENDING</span> review.</>
                                )}
                            </p>
                            {docFiling && <DocumentFilingReport state={docFiling} />}
                        </div>
                         <div className="flex items-center gap-2">
                            <button
                                onClick={() => setIsProfileModalOpen(true)}
                                className="flex items-center gap-2 px-4 py-2 bg-white text-primary border border-primary/20 rounded-lg text-sm font-bold hover:bg-zinc-50 transition-all shadow-sm active:scale-95 whitespace-nowrap self-center"
                            >
                                <Eye className="h-4 w-4" />
                                View Profile
                            </button>
                            <button
                                onClick={handleReset}
                                disabled={!!docFiling?.running}
                                title={docFiling?.running ? "Wait until the documents are filed" : undefined}
                                className="flex items-center gap-2 px-4 py-2 bg-white text-zinc-600 border border-zinc-200 rounded-lg text-sm font-bold hover:bg-zinc-50 transition-all shadow-sm active:scale-95 whitespace-nowrap self-center disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                Register Another
                            </button>
                            <button
                                onClick={() => {
                                    const classId = submitSuccess.class_id || resolveClassIdFromGrade(classes, formData.admissionLevel);
                                    router.push(`/studentwise-fees?ccNumber=${submitSuccess.cc_number || submitSuccess.cc || ""}&classId=${classId || ""}&campusId=${submitSuccess.campus_id || ""}&academicYear=${submitSuccess.academic_year || ""}`);
                                }}
                                className="flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white rounded-lg text-sm font-bold hover:bg-emerald-700 transition-all shadow-md active:scale-95 whitespace-nowrap self-center"
                            >
                                <CreditCard className="h-4 w-4" />
                                Setup Fee Schedule
                            </button>
                        </div>
                    </div>
                )}
                {submitError && (
                    <div className="mx-6 mb-0 mt-4 flex items-start gap-3 bg-red-50 border border-red-200 text-red-800 rounded-xl p-4 text-sm animate-in fade-in duration-300">
                        <AlertCircle className="h-5 w-5 text-red-500 flex-shrink-0 mt-0.5" />
                        <div>
                            <p className="font-semibold">Submission failed</p>
                            <p className="text-red-700 mt-0.5">{submitError}</p>
                        </div>
                    </div>
                )}

                {/* Wizard Footer (Sticky controls) */}
                <div className="px-6 py-4 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 flex items-center justify-between">
                    <button
                        onClick={handlePrev}
                        disabled={isFirstStep || isSubmitting}
                        className={`inline-flex items-center px-4 py-2 border rounded-lg text-sm font-medium transition-all ${isFirstStep || isSubmitting ? 'border-zinc-200 dark:border-zinc-800 text-zinc-400 bg-zinc-50 dark:bg-zinc-900 cursor-not-allowed' : 'border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 bg-white dark:bg-zinc-950 hover:bg-zinc-50 dark:hover:bg-zinc-900 dark:bg-zinc-900 hover:text-zinc-900 dark:text-zinc-100 active:scale-95'}`}
                    >
                        <ChevronLeft className="h-4 w-4 mr-1.5" /> Previous
                    </button>

                    {!isLastStep ? (
                        <button
                            onClick={handleNext}
                            className="inline-flex items-center px-5 py-2 border border-transparent rounded-lg text-sm font-medium text-white bg-primary hover:bg-primary/90 shadow-sm shadow-primary/20 transition-all active:scale-95"
                        >
                            Next Page <ChevronRight className="h-4 w-4 ml-1.5" />
                        </button>
                    ) : (
                        <>
                        {!access.can("register") && (
                            <p className="mr-4 self-center text-xs font-medium text-amber-600 dark:text-amber-400">
                                You do not have permission to register an admission. Ask a super admin to grant it in People &amp; Access.
                            </p>
                        )}
                        <button
                            onClick={() => void handleSubmit()}
                            disabled={isSubmitting || !!submitSuccess || !access.can("register")}
                            className="inline-flex items-center px-6 py-2 border border-transparent rounded-lg text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700 shadow-sm shadow-emerald-600/20 transition-all active:scale-95 disabled:opacity-60 disabled:cursor-not-allowed"
                        >
                            {isSubmitting
                                ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" /> Submitting...</>
                                : submitSuccess
                                    ? <><CheckCircle className="h-4 w-4 mr-2" /> Submitted</>
                                    : <><Save className="h-4 w-4 mr-2" /> Submit Registration</>
                            }
                        </button>
                        </>
                    )}
                </div>

            </div>

            {/* View Profile Modal - triggered directly on complete */}
            {
                submitSuccess && isProfileModalOpen && (
                    <StudentProfileModal
                        studentId={submitSuccess.id}
                        student={submitSuccess}
                        onClose={() => setIsProfileModalOpen(false)}
                        onUpdate={(updated) => updated && setSubmitSuccess(updated)}
                    />
                )
            }

            {/* Delete Quick Admission confirmation modal */}
            {gateOpen && (
                <AdmissionTestGate
                    classId={resolveClassIdFromGrade(classes, formData.admissionLevel) || null}
                    classLabel={formData.admissionLevel || "no class yet"}
                    childName={formData.candidateName}
                    onClose={() => setGateOpen(false)}
                    onChoose={(choice) => void handleSubmit(choice)}
                />
            )}
            {isDeleteModalOpen && prefillCc && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
                    <div className="bg-white dark:bg-zinc-950 border-2 border-rose-500 rounded-2xl shadow-2xl w-full max-w-md p-6 space-y-5 animate-in zoom-in-95 duration-200">
                        <div className="flex items-start gap-3">
                            <div className="p-2.5 bg-rose-100 dark:bg-rose-900/30 rounded-xl text-rose-600 shrink-0">
                                <Trash2 className="h-5 w-5" />
                            </div>
                            <div>
                                <p className="text-sm font-black text-zinc-900 dark:text-zinc-100 uppercase">Permanently Delete This Record</p>
                                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1">
                                    This will permanently remove Quick Admission C.C. # {prefillCc} and all associated data. This cannot be undone.
                                </p>
                            </div>
                        </div>

                        <div className="space-y-2">
                            <label className="block text-[10px] font-black text-rose-600 uppercase tracking-wider">
                                Type C.C. # <span className="font-mono">{prefillCc}</span> to confirm
                            </label>
                            <input
                                type="text"
                                value={deleteConfirmText}
                                onChange={(e) => setDeleteConfirmText(e.target.value)}
                                placeholder={`ENTER ${prefillCc} TO CONFIRM`}
                                className="w-full h-11 px-4 text-sm font-mono font-black text-rose-600 bg-rose-50 dark:bg-rose-900/10 border-2 border-rose-100 dark:border-rose-900/30 rounded-xl outline-none focus:border-rose-500 transition-all text-center"
                            />
                        </div>

                        <div className="flex gap-3">
                            <button
                                type="button"
                                onClick={() => { setIsDeleteModalOpen(false); setDeleteConfirmText(""); }}
                                className="flex-1 h-11 text-xs font-black uppercase tracking-wider bg-zinc-100 dark:bg-zinc-900 text-zinc-500 rounded-xl hover:bg-zinc-200 dark:hover:bg-zinc-800 transition-all"
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                onClick={handleDeleteQuickAdmission}
                                disabled={isDeletingRecord || deleteConfirmText !== String(prefillCc)}
                                className="flex-1 h-11 flex items-center justify-center gap-2 text-xs font-black uppercase tracking-wider bg-rose-600 text-white rounded-xl hover:bg-rose-700 disabled:opacity-50 transition-all shadow-lg shadow-rose-200"
                            >
                                {isDeletingRecord ? <Loader2 className="h-4 w-4 animate-spin" /> : "Confirm & Delete"}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            <VideoDemoModal
                isOpen={isDemoOpen}
                onClose={() => setIsDemoOpen(false)}
                videoUrl={registrationDemoVideoUrl}
                title="Registration Form Demo"
            />
        </div>
        </>
    );
}
