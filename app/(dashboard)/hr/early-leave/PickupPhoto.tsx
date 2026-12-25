"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, ImagePlus } from "lucide-react";
import { Banner, Button, FieldLabel, Modal } from "@/components/ui";

export function PrivateImage({ image }: { image: Blob }) {
    const img = useRef<HTMLImageElement>(null);
    useEffect(() => {
        const src = URL.createObjectURL(image);
        if (img.current) img.current.src = src;
        return () => URL.revokeObjectURL(src);
    }, [image]);
    // Temporary object URLs must never pass through a remote image optimizer.
    // eslint-disable-next-line @next/next/no-img-element
    return <img ref={img} alt="Person collecting the student" className="max-h-64 max-w-full rounded-xl" />;
}

async function snapshot(source: HTMLVideoElement | ImageBitmap) {
    const [width, height] =
        source instanceof HTMLVideoElement ? [source.videoWidth, source.videoHeight] : [source.width, source.height];
    if (!width || !height) throw new Error();
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 640 / Math.max(width, height));
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error();
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    return new Promise<Blob>((resolve, reject) =>
        canvas.toBlob(
            (blob) => (blob && blob.size <= 300 * 1024 ? resolve(blob) : reject(new Error())),
            "image/jpeg",
            0.8,
        ),
    );
}

function Capture({ onClose, onPhoto }: { onClose: () => void; onPhoto: (image: Blob) => void }) {
    const video = useRef<HTMLVideoElement>(null);
    const [ready, setReady] = useState(false);
    const [error, setError] = useState(false);
    useEffect(() => {
        let disposed = false;
        let stream: MediaStream | undefined;
        const stop = () => stream?.getTracks().forEach((track) => track.stop());
        async function open() {
            try {
                stream = await navigator.mediaDevices.getUserMedia({
                    video: { facingMode: "environment" },
                    audio: false,
                });
                if (disposed || !video.current) stop();
                else video.current.srcObject = stream;
            } catch {
                if (!disposed) setError(true);
            }
        }
        void open();
        return () => {
            disposed = true;
            stop();
        };
    }, []);
    return (
        <Modal
            title="Pickup photo"
            icon={Camera}
            onClose={onClose}
            footer={
                <>
                    <Button onClick={onClose}>Cancel</Button>
                    <Button
                        variant="primary"
                        disabled={!ready || error}
                        onClick={async () => {
                            try {
                                onPhoto(await snapshot(video.current!));
                            } catch {
                                setError(true);
                            }
                        }}
                    >
                        Take photo
                    </Button>
                </>
            }
        >
            {error ? (
                <Banner tone="warn">Camera unavailable. Allow camera access or choose a photo instead.</Banner>
            ) : (
                <video
                    className="max-h-[55vh] w-full rounded-xl"
                    ref={video}
                    muted
                    autoPlay
                    playsInline
                    onPlaying={() => setReady(true)}
                />
            )}
        </Modal>
    );
}

export function PickupPhoto({
    image,
    onChange,
    onBusy,
}: {
    onBusy: (busy: boolean) => void;
    image: Blob | null;
    onChange: (photo: Blob | null) => void;
}) {
    const input = useRef<HTMLInputElement>(null);
    const [camera, setCamera] = useState(false);
    const [error, setError] = useState(false);
    const [busy, setBusy] = useState(false);
    return (
        <div className="space-y-2">
            <FieldLabel>Pickup photo (optional)</FieldLabel>
            <p className="text-[13px] text-ink-2">
                Ask permission before taking a photo. Only authorized staff can open it.
            </p>
            {image && <PrivateImage image={image} />}
            <div className="flex flex-wrap items-center gap-2">
                <Button
                    disabled={busy}
                    onClick={() => {
                        setError(false);
                        setCamera(true);
                    }}
                >
                    <Camera size={16} />
                    Use camera
                </Button>
                <Button disabled={busy} onClick={() => input.current?.click()}>
                    <ImagePlus size={16} />
                    Choose photo
                </Button>
                {image && (
                    <Button variant="ghost" onClick={() => onChange(null)}>
                        Remove
                    </Button>
                )}
            </div>
            <input
                ref={input}
                hidden
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (!file) return;
                    onBusy(true);
                    setBusy(true);
                    setError(false);
                    onChange(null);
                    try {
                        if (
                            file.size > 12 * 1024 * 1024 ||
                            !["image/jpeg", "image/png", "image/webp"].includes(file.type)
                        )
                            throw new Error();
                        const bitmap = await createImageBitmap(file);
                        try {
                            onChange(await snapshot(bitmap));
                        } finally {
                            bitmap.close();
                        }
                    } catch {
                        setError(true);
                    } finally {
                        setBusy(false);
                        onBusy(false);
                    }
                }}
            />
            {error && <Banner tone="bad">Choose a smaller JPEG, PNG or WebP image, up to 12 MB.</Banner>}
            {camera && (
                <Capture
                    onClose={() => setCamera(false)}
                    onPhoto={(photo) => {
                        onChange(photo);
                        setCamera(false);
                    }}
                />
            )}
        </div>
    );
}
