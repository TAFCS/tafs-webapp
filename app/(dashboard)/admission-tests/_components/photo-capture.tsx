"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Camera, ImageUp, Trash2 } from "lucide-react";
import toast from "react-hot-toast";
import { Button, FieldLabel, Modal } from "@/components/ui";

/** The passport ratio: 35 mm wide, 45 mm tall. */
const FRAME_W = 280;
const FRAME_H = 360;
/** What is uploaded: 350 × 450 px, JPEG (the PDF embeds JPEG and PNG, not WebP). */
const OUT_W = 350;
const OUT_H = 450;
const MAX_BYTES = 10 * 1024 * 1024;

/** Whether this computer has a camera. Labels need permission; the list itself does not. */
function useHasCamera() {
    const [has, setHas] = useState(false);
    useEffect(() => {
        let live = true;
        const md = typeof navigator !== "undefined" ? navigator.mediaDevices : undefined;
        if (!md?.enumerateDevices || !md.getUserMedia) return;
        md.enumerateDevices()
            .then((list) => live && setHas(list.some((d) => d.kind === "videoinput")))
            .catch(() => undefined);
        return () => {
            live = false;
        };
    }, []);
    return has;
}

/**
 * TAFSD-750: the child's photo. "Take photo" (shown only when a camera is
 * found) or "Upload photo"; both go through the 35×45 crop. `value` is the
 * cropped JPEG, ready to upload.
 */
export function PhotoCapture({
    value,
    onChange,
    existingUrl,
    disabled,
    showLabel = true,
}: {
    value: Blob | null;
    onChange: (b: Blob | null) => void;
    existingUrl?: string | null;
    disabled?: boolean;
    /** Off where the card's title already says Photo. */
    showLabel?: boolean;
}) {
    const hasCamera = useHasCamera();
    const [camera, setCamera] = useState(false);
    const [source, setSource] = useState<string | null>(null);
    const fileRef = useRef<HTMLInputElement>(null);
    const preview = useObjectUrl(value);
    const [brokenUrl, setBrokenUrl] = useState<string | null>(null);

    const pickFile = (f: File | undefined) => {
        if (!f) return;
        if (!/^image\/(jpeg|png|webp)$/.test(f.type)) {
            toast.error("Pick a JPEG, PNG or WebP photo");
            return;
        }
        if (f.size > MAX_BYTES) {
            toast.error("The photo is larger than 10 MB");
            return;
        }
        setSource(URL.createObjectURL(f));
    };

    const shown = preview ?? existingUrl ?? null;
    return (
        <div>
            {showLabel && <FieldLabel>Photo</FieldLabel>}
            <div className="flex items-start gap-4">
                <div className="flex h-[90px] w-[70px] shrink-0 items-center justify-center overflow-hidden rounded-md border border-line bg-sunken">
                    {shown && shown !== brokenUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={shown} alt="The child's photo" className="h-full w-full object-cover" onError={() => setBrokenUrl(shown)} />
                    ) : (
                        <span className="px-1 text-center text-[11px] text-ink-3">{shown ? "Photo didn't load" : "No photo"}</span>
                    )}
                </div>
                <div className="flex flex-col items-start gap-2">
                    <div className="flex flex-wrap gap-2">
                        {hasCamera && (
                            <Button size="sm" onClick={() => setCamera(true)} disabled={disabled}>
                                <Camera className="h-4 w-4" aria-hidden />
                                Take photo
                            </Button>
                        )}
                        <Button size="sm" onClick={() => fileRef.current?.click()} disabled={disabled}>
                            <ImageUp className="h-4 w-4" aria-hidden />
                            Upload photo
                        </Button>
                        {value && (
                            <Button size="sm" variant="ghost" onClick={() => onChange(null)} disabled={disabled}>
                                <Trash2 className="h-4 w-4" aria-hidden />
                                Remove
                            </Button>
                        )}
                    </div>
                    <p className="text-[12px] text-ink-3">Cropped to passport size, 35 × 45. Optional: the slip prints a box to paste one in.</p>
                    <input
                        ref={fileRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="sr-only"
                        aria-label="Photo file"
                        onChange={(e) => {
                            pickFile(e.target.files?.[0]);
                            e.target.value = "";
                        }}
                    />
                </div>
            </div>

            {camera && (
                <CameraDialog
                    onClose={() => setCamera(false)}
                    onShot={(url) => {
                        setCamera(false);
                        setSource(url);
                    }}
                />
            )}
            {source && (
                <CropDialog
                    src={source}
                    onClose={() => {
                        URL.revokeObjectURL(source);
                        setSource(null);
                    }}
                    onDone={(blob) => {
                        URL.revokeObjectURL(source);
                        setSource(null);
                        onChange(blob);
                    }}
                />
            )}
        </div>
    );
}

function useObjectUrl(blob: Blob | null) {
    const url = useMemo(() => (blob ? URL.createObjectURL(blob) : null), [blob]);
    useEffect(
        () => () => {
            if (url) URL.revokeObjectURL(url);
        },
        [url],
    );
    return url;
}

function CameraDialog({ onClose, onShot }: { onClose: () => void; onShot: (url: string) => void }) {
    const videoRef = useRef<HTMLVideoElement>(null);
    const [error, setError] = useState<string | null>(null);
    const [ready, setReady] = useState(false);

    useEffect(() => {
        let stream: MediaStream | null = null;
        let live = true;
        navigator.mediaDevices
            .getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 960 } }, audio: false })
            .then((s) => {
                if (!live) {
                    s.getTracks().forEach((t) => t.stop());
                    return;
                }
                stream = s;
                if (videoRef.current) {
                    videoRef.current.srcObject = s;
                    void videoRef.current.play();
                }
            })
            .catch((e: Error) => setError(e.name === "NotAllowedError" ? "The browser was not allowed to use the camera. Allow it in the address bar, or upload a photo instead." : "Couldn't start the camera. Upload a photo instead."));
        return () => {
            live = false;
            stream?.getTracks().forEach((t) => t.stop());
        };
    }, []);

    const shoot = () => {
        const v = videoRef.current;
        if (!v || !v.videoWidth) return;
        const c = document.createElement("canvas");
        c.width = v.videoWidth;
        c.height = v.videoHeight;
        c.getContext("2d")!.drawImage(v, 0, 0);
        c.toBlob((b) => b && onShot(URL.createObjectURL(b)), "image/jpeg", 0.92);
    };

    return (
        <Modal
            title="Take the photo"
            subtitle="Face the camera, plain background behind. You crop it next."
            onClose={onClose}
            width={640}
            footer={
                <>
                    <Button onClick={onClose}>Cancel</Button>
                    <Button variant="primary" onClick={shoot} disabled={!ready || !!error}>
                        <Camera className="h-4 w-4" aria-hidden />
                        Capture
                    </Button>
                </>
            }
        >
            {error ? (
                <p className="text-[13px] text-bad">{error}</p>
            ) : (
                <div className="overflow-hidden rounded-lg bg-ink">
                    <video ref={videoRef} playsInline muted onLoadedData={() => setReady(true)} className="block w-full" aria-label="Camera preview" />
                </div>
            )}
        </Modal>
    );
}

/** Drag to place, zoom to fit: the frame is what gets uploaded. */
function CropDialog({ src, onClose, onDone }: { src: string; onClose: () => void; onDone: (b: Blob) => void }) {
    const [img, setImg] = useState<HTMLImageElement | null>(null);
    const [zoom, setZoom] = useState(1);
    // Null until the photo is moved: it sits centred.
    const [moved, setMoved] = useState<{ x: number; y: number } | null>(null);
    const drag = useRef<{ x: number; y: number; px: number; py: number } | null>(null);

    useEffect(() => {
        const i = new Image();
        i.onload = () => setImg(i);
        i.onerror = () => toast.error("Couldn't read that photo");
        i.src = src;
    }, [src]);

    const cover = img ? Math.max(FRAME_W / img.naturalWidth, FRAME_H / img.naturalHeight) : 1;
    const w = img ? img.naturalWidth * cover * zoom : FRAME_W;
    const h = img ? img.naturalHeight * cover * zoom : FRAME_H;
    const clamp = (x: number, y: number) => ({ x: Math.min(0, Math.max(FRAME_W - w, x)), y: Math.min(0, Math.max(FRAME_H - h, y)) });
    // The frame stays covered whatever the zoom.
    const pos = moved ? clamp(moved.x, moved.y) : { x: (FRAME_W - w) / 2, y: (FRAME_H - h) / 2 };

    const save = () => {
        if (!img) return;
        const k = OUT_W / FRAME_W;
        const c = document.createElement("canvas");
        c.width = OUT_W;
        c.height = OUT_H;
        const ctx = c.getContext("2d")!;
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, OUT_W, OUT_H);
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(img, pos.x * k, pos.y * k, w * k, h * k);
        c.toBlob((b) => (b ? onDone(b) : toast.error("Couldn't crop the photo")), "image/jpeg", 0.9);
    };

    return (
        <Modal
            title="Crop the photo"
            subtitle="Drag the photo to place the face in the frame. Head and shoulders, passport size."
            onClose={onClose}
            width={440}
            closeOnBackdrop={false}
            footer={
                <>
                    <Button onClick={onClose}>Cancel</Button>
                    <Button variant="primary" onClick={save} disabled={!img}>
                        Use this photo
                    </Button>
                </>
            }
        >
            <div className="flex flex-col items-center gap-4">
                <div
                    className="relative touch-none select-none overflow-hidden rounded-md border border-line-strong bg-sunken"
                    style={{ width: FRAME_W, height: FRAME_H, cursor: img ? "grab" : "default" }}
                    onPointerDown={(e) => {
                        (e.target as HTMLElement).setPointerCapture(e.pointerId);
                        drag.current = { x: e.clientX, y: e.clientY, px: pos.x, py: pos.y };
                    }}
                    onPointerMove={(e) => {
                        const d = drag.current;
                        if (d) setMoved(clamp(d.px + e.clientX - d.x, d.py + e.clientY - d.y));
                    }}
                    onPointerUp={() => (drag.current = null)}
                    onPointerCancel={() => (drag.current = null)}
                >
                    {img && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={src} alt="" draggable={false} className="pointer-events-none absolute max-w-none" style={{ left: pos.x, top: pos.y, width: w, height: h }} />
                    )}
                    {/* Where the face goes: an oval guide, no effect on the crop. */}
                    <div className="pointer-events-none absolute left-1/2 top-[14%] h-[52%] w-[60%] -translate-x-1/2 rounded-[50%] border border-dashed border-white/80" aria-hidden />
                </div>
                <div className="w-full max-w-[280px]">
                    <FieldLabel htmlFor="photo-zoom">Zoom</FieldLabel>
                    <input id="photo-zoom" type="range" min={1} max={4} step={0.01} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} className="w-full accent-[var(--color-brand)]" />
                </div>
            </div>
        </Modal>
    );
}
