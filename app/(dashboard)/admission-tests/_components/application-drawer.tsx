"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { FileCheck2, Loader2, MessageCircle, Printer, UserPlus } from "lucide-react";
import toast from "react-hot-toast";
import { Button, Drawer, Field, Modal, Tag, buttonCls, cx, inputCls, num } from "@/components/ui";
import { admissionErrMsg, admissionTestsService, clock12, openPdf, plainDate, shortDate, type Application, type ApplicationRow } from "@/lib/admission-tests.service";
import { ApplicationStatusWord } from "./application-status";
import { PhotoCapture } from "./photo-capture";

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
    return (
        <div className="grid grid-cols-[140px_1fr] gap-3 py-2 text-[13px]">
            <dt className="text-ink-3">{label}</dt>
            <dd className="min-w-0 text-ink">{children}</dd>
        </div>
    );
}

function Linked({ row, onOpen }: { row: ApplicationRow; onOpen: (id: number) => void }) {
    return (
        <button type="button" onClick={() => onOpen(row.id)} className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5 text-left text-[13px] hover:bg-sunken">
            <span className="font-medium text-ink">{row.app_no}</span>
            <span className="text-ink-3">
                {row.class.code} · {shortDate(row.test_date)}
            </span>
            <span className="ml-auto">
                <ApplicationStatusWord status={row.status} />
            </span>
        </button>
    );
}

/**
 * TAFSD-750: one application. Its facts, the test as booked, the photo, the
 * slip to reprint and the WhatsApp button. Results come in TAFSD-751.
 */
/** The Karachi date of a timestamp, as yyyy-mm-dd. */
const karachiDay = (ts: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" }).format(new Date(ts));

export function ApplicationDrawer({
    id,
    canBook,
    canOverride,
    canIssueOffer,
    canRegister,
    onClose,
    onOpen,
    onChanged,
}: {
    id: number;
    canBook: boolean;
    /** Close and Reopen need “Change a recorded result”. */
    canOverride: boolean;
    /** Printing the offer letter needs “Issue the offer letter”. */
    canIssueOffer: boolean;
    /** Starting Form #1 needs Registration's “Register an admission”. */
    canRegister: boolean;
    onClose: () => void;
    onOpen: (id: number) => void;
    onChanged: () => void;
}) {
    const [app, setApp] = useState<Application | null>(null);
    const [failed, setFailed] = useState(false);
    const [photo, setPhoto] = useState<Blob | null>(null);
    const [uploading, setUploading] = useState(false);
    const [printing, setPrinting] = useState(false);
    const [closing, setClosing] = useState(false);
    const [closeNote, setCloseNote] = useState("");
    const [busy, setBusy] = useState(false);

    const change = async (fn: () => Promise<Application>, done: string) => {
        setBusy(true);
        try {
            setApp(await fn());
            toast.success(done);
            onChanged();
            return true;
        } catch (err) {
            toast.error(admissionErrMsg(err, "Couldn't save"));
            return false;
        } finally {
            setBusy(false);
        }
    };

    useEffect(() => {
        let live = true;
        admissionTestsService
            .getApplication(id)
            .then((a) => live && setApp(a))
            .catch((err) => {
                if (!live) return;
                setFailed(true);
                toast.error(admissionErrMsg(err, "Couldn't load the application"));
            });
        return () => {
            live = false;
        };
    }, [id]);

    const savePhoto = async (blob: Blob | null) => {
        setPhoto(blob);
        if (!blob || !app) return;
        setUploading(true);
        try {
            setApp(await admissionTestsService.uploadPhoto(app.id, blob));
            setPhoto(null);
            toast.success("Photo saved. Reprint the slip to include it.");
            onChanged();
        } catch (err) {
            toast.error(admissionErrMsg(err, "Couldn't save the photo"));
        } finally {
            setUploading(false);
        }
    };

    const print = async () => {
        if (!app) return;
        setPrinting(true);
        try {
            await openPdf(() => admissionTestsService.slip(app.id), `admission-test-slip-${app.app_no}.pdf`);
        } catch (err) {
            toast.error(admissionErrMsg(err, "Couldn't open the slip"));
        } finally {
            setPrinting(false);
        }
    };

    const [printingOffer, setPrintingOffer] = useState(false);
    const printOffer = async () => {
        if (!app) return;
        setPrintingOffer(true);
        try {
            await openPdf(() => admissionTestsService.offerLetter(app.id), `offer-letter-${app.app_no}.pdf`);
            // The first print stamps the date and the deadline; WhatsApp now carries them.
            if (!app.offer_issued_at) {
                setApp(await admissionTestsService.getApplication(app.id));
                onChanged();
            }
        } catch (err) {
            toast.error(admissionErrMsg(err, "Couldn't open the offer letter"));
        } finally {
            setPrintingOffer(false);
        }
    };

    const snap = app?.setup_snapshot ?? null;
    const offerable = (app?.status === "PASSED" || app?.status === "REGISTERED") && !!app?.offered_class;
    const photoLocked = app?.status === "REGISTERED" || app?.status === "CLOSED";
    return (
        <Drawer
            title={app ? app.full_name : "Application"}
            subtitle={app ? `${app.app_no} · ${app.class.code}${app.discipline ? ` ${app.discipline}` : ""} · ${app.campus.name}` : undefined}
            onClose={onClose}
            width={600}
            footer={
                app && (
                    <>
                        {canOverride && app.status === "CLOSED" && (
                            <Button variant="ghost" className="mr-auto" disabled={busy} onClick={() => void change(() => admissionTestsService.reopen(app.id), `${app.app_no} reopened`)}>
                                Reopen
                            </Button>
                        )}
                        {canOverride && app.status !== "CLOSED" && app.status !== "REGISTERED" && (
                            <Button variant="ghost" className="mr-auto" disabled={busy} onClick={() => setClosing(true)}>
                                Close application
                            </Button>
                        )}
                        {app.whatsapp_url ? (
                            <a
                                href={app.whatsapp_url}
                                target="_blank"
                                rel="noreferrer"
                                className={buttonCls("secondary")}
                                title={offerable ? (app.offer_issued_at ? "Opens WhatsApp with the offer message and a link to the offer letter, until the last day to register" : "Print the offer letter first: the message then carries its link") : "Opens WhatsApp with the message and a link to the test slip, until the test day is over"}
                            >
                                <MessageCircle className="h-4 w-4" aria-hidden />
                                Send on WhatsApp
                            </a>
                        ) : (
                            <Button disabled title="The parent's phone is not a mobile number WhatsApp can reach">
                                <MessageCircle className="h-4 w-4" aria-hidden />
                                Send on WhatsApp
                            </Button>
                        )}
                        <Button variant={offerable ? "secondary" : "primary"} onClick={() => void print()} disabled={printing}>
                            {printing ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Printer className="h-4 w-4" aria-hidden />}
                            Print test slip
                        </Button>
                        {offerable && (
                            <Button
                                variant="primary"
                                onClick={() => void printOffer()}
                                disabled={printingOffer || !canIssueOffer}
                                title={canIssueOffer ? undefined : "Printing the offer letter needs “Issue the offer letter”"}
                            >
                                {printingOffer ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <FileCheck2 className="h-4 w-4" aria-hidden />}
                                {app.offer_issued_at ? "Reprint offer letter" : "Print offer letter"}
                            </Button>
                        )}
                    </>
                )
            }
        >
            {!app ? (
                failed ? (
                    <p className="text-[13px] text-ink-2">Couldn&apos;t load the application.</p>
                ) : (
                    <div className="space-y-3" aria-label="Loading">
                        {[0, 1, 2, 3].map((i) => (
                            <div key={i} className="h-5 rounded bg-sunken" />
                        ))}
                    </div>
                )
            ) : (
                <div className="space-y-6">
                    <div className="flex flex-wrap items-center gap-2">
                        <ApplicationStatusWord status={app.status} />
                        {app.is_retake && <Tag>Retake</Tag>}
                        {app.is_overseas && <Tag>Overseas</Tag>}
                    </div>

                    {(app.status === "PASSED" || app.status === "FAILED" || (app.score && app.score.missing.length < app.marks.length)) && (
                        <section>
                            <h3 className="text-[13px] font-semibold text-ink">Result</h3>
                            <dl className="mt-1 divide-y divide-line">
                                {app.marks.map((m) => (
                                    <Fact key={m.subject_id} label={m.name}>
                                        <span className="tabular-nums">
                                            {m.marks ?? "—"} / {m.max_marks}
                                        </span>
                                    </Fact>
                                ))}
                                {app.score && app.score.percent != null && (
                                    <Fact label="Total">
                                        <span className="tabular-nums">
                                            {app.score.obtained} / {app.score.max} ({app.score.percent}%)
                                        </span>
                                    </Fact>
                                )}
                                {app.offered_class && (
                                    <Fact label="Offered class">
                                        {app.offered_class.code}
                                        {app.result_note ? <span className="text-ink-2"> · {app.result_note}</span> : null}
                                    </Fact>
                                )}
                                {app.student_cc != null ? (
                                    <Fact label="Registered">C.C. # {app.student_cc}</Fact>
                                ) : app.status === "PASSED" && app.offered_class ? (
                                    <Fact label="Registration">
                                        {canRegister ? (
                                            <Link href={`/identity/register/registration-form?application=${app.id}`} className={buttonCls("secondary", "sm")}>
                                                <UserPlus className="h-3.5 w-3.5" aria-hidden />
                                                Start registration (Form #1)
                                            </Link>
                                        ) : (
                                            <span className="text-ink-2">Starting Form #1 needs “Register an admission”</span>
                                        )}
                                    </Fact>
                                ) : null}
                                {offerable && (
                                    <Fact label="Offer letter">
                                        {app.offer_issued_at ? (
                                            <>
                                                Issued {shortDate(karachiDay(app.offer_issued_at))}
                                                {app.offer_deadline ? <span className="text-ink-2"> · register by {shortDate(app.offer_deadline)}</span> : null}
                                            </>
                                        ) : (
                                            <span className="text-ink-2">Not printed yet. Print it before sending on WhatsApp, so the message has its link.</span>
                                        )}
                                    </Fact>
                                )}
                            </dl>
                        </section>
                    )}

                    <section>
                        <h3 className="text-[13px] font-semibold text-ink">Test</h3>
                        <dl className="mt-1 divide-y divide-line">
                            <Fact label="Date">{shortDate(app.test_date)}</Fact>
                            <Fact label="Time">{clock12(app.test_time) || "—"}</Fact>
                            <Fact label="Venue">{app.venue ?? "—"}</Fact>
                            <Fact label="Academic year">{app.session.replace("-", " – ")}</Fact>
                        </dl>
                    </section>

                    <section>
                        <h3 className="text-[13px] font-semibold text-ink">Child and parent</h3>
                        <dl className="mt-1 divide-y divide-line">
                            <Fact label="Date of birth">{plainDate(app.dob)}</Fact>
                            <Fact label="Gender">{app.gender ?? "—"}</Fact>
                            <Fact label="Parent">{app.parent_name ?? "—"}</Fact>
                            <Fact label="Phone">{app.parent_phone ?? "—"}</Fact>
                            <Fact label="Booked">
                                {new Date(app.created_at).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" })}
                                {app.created_by ? ` by ${app.created_by}` : ""}
                            </Fact>
                        </dl>
                    </section>

                    <section>
                        <PhotoCapture value={photo} onChange={(b) => void savePhoto(b)} existingUrl={app.photo_url} disabled={!canBook || uploading || photoLocked} />
                        {!canBook && <p className="mt-2 text-[12px] text-ink-3">Changing the photo needs “Book a test”.</p>}
                    </section>

                    {snap && (
                        <section>
                            <h3 className="text-[13px] font-semibold text-ink">Subjects as booked</h3>
                            <p className="mt-0.5 text-[12px] text-ink-3">Kept from the day of booking, so the slip reprints the same.</p>
                            <table className="mt-2 w-full border-collapse text-[13px]">
                                <tbody>
                                    {snap.subjects.map((s) => (
                                        <tr key={s.subject_id} className="border-b border-line">
                                            <td className="py-2 text-ink">{s.name}</td>
                                            <td className="py-2 text-ink-3">{s.syllabus_text ? "Syllabus typed" : "No syllabus"}</td>
                                            <td className={cx("py-2", num)}>{s.max_marks}</td>
                                        </tr>
                                    ))}
                                    <tr>
                                        <td className="py-2 font-semibold text-ink">Total</td>
                                        <td />
                                        <td className={cx("py-2 font-semibold", num)}>{snap.total_marks}</td>
                                    </tr>
                                </tbody>
                            </table>
                        </section>
                    )}

                    {(app.previous || app.retakes.length > 0) && (
                        <section>
                            <h3 className="text-[13px] font-semibold text-ink">Linked applications</h3>
                            <div className="mt-2 divide-y divide-line rounded-lg border border-line">
                                {app.previous && (
                                    <div>
                                        <p className="px-3 pt-2 text-[12px] text-ink-3">Retake of</p>
                                        <Linked row={app.previous} onOpen={onOpen} />
                                    </div>
                                )}
                                {app.retakes.map((r) => (
                                    <div key={r.id}>
                                        <p className="px-3 pt-2 text-[12px] text-ink-3">Retaken as</p>
                                        <Linked row={r} onOpen={onOpen} />
                                    </div>
                                ))}
                            </div>
                        </section>
                    )}
                </div>
            )}
            {closing && app && (
                <Modal
                    title={`Close ${app.app_no}?`}
                    subtitle={`${app.full_name}'s application stops here. It can be reopened later.`}
                    onClose={() => setClosing(false)}
                    closeOnBackdrop={false}
                    footer={
                        <>
                            <Button onClick={() => setClosing(false)}>Cancel</Button>
                            <Button
                                variant="danger"
                                disabled={busy || !closeNote.trim()}
                                onClick={async () => {
                                    if (await change(() => admissionTestsService.close(app.id, closeNote.trim()), `${app.app_no} closed`)) {
                                        setClosing(false);
                                        setCloseNote("");
                                    }
                                }}
                            >
                                Close application
                            </Button>
                        </>
                    }
                >
                    <Field label="Why" htmlFor="close-note" hint="For example: family declined, or chose another school.">
                        <input id="close-note" className={inputCls} value={closeNote} onChange={(e) => setCloseNote(e.target.value)} maxLength={500} />
                    </Field>
                </Modal>
            )}
        </Drawer>
    );
}
