"use client";

// The notifications bell, as in the portfolio: a grey 36px circle at the end
// of the page header's actions. The counts and the live listener live in the
// shell (useNotificationFeed), so they keep running whichever page is open.
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Bell } from "lucide-react";
import toast from "react-hot-toast";
import api from "@/lib/api";
import { useSocket } from "@/context/SocketContext";
import { staffNotificationsService, type StaffNotification } from "@/lib/staff-notifications.service";
import { cx, useDismiss } from "@/components/ui";
import { NotificationPanel } from "./notification-panel";

export type NotificationFeed = {
    /** Students flagged for attention (the old header's dot). */
    flagged: number;
    /** TAFSD-429: the user's own unread notifications (e.g. their notice was approved). */
    unread: number;
    setUnread: (n: number) => void;
};

/** The counts behind the bell, refreshed every five minutes and on each live notification. */
export function useNotificationFeed(): NotificationFeed {
    const [flagged, setFlagged] = useState(0);
    const [unread, setUnread] = useState(0);
    const { socket } = useSocket();

    useEffect(() => {
        const refresh = () => {
            api.get("/v1/student-flags/all/notifications/count")
                .then(({ data }) => setFlagged(Number(data.data?.count ?? 0)))
                .catch((error) => console.error("Failed to fetch notification count:", error));
            staffNotificationsService.unreadCount().then(setUnread);
        };
        refresh();
        const interval = setInterval(refresh, 5 * 60 * 1000);
        return () => clearInterval(interval);
    }, []);

    // Live: count it and show it the moment it arrives.
    useEffect(() => {
        if (!socket) return;
        const onNotification = (n: StaffNotification) => {
            setUnread((c) => c + 1);
            toast(`${n.title}\n${n.body}`, { icon: "🔔", duration: 6000 });
        };
        socket.on("staffNotification", onNotification);
        return () => {
            socket.off("staffNotification", onNotification);
        };
    }, [socket]);

    return useMemo(() => ({ flagged, unread, setUnread }), [flagged, unread]);
}

/** Opens the notifications panel under it, kept inside the window on a phone. */
export function NotificationBell({ feed }: { feed: NotificationFeed }) {
    const [open, setOpen] = useState(false);
    const [place, setPlace] = useState<CSSProperties>();
    const ref = useRef<HTMLDivElement>(null);
    const close = useCallback(() => setOpen(false), []);
    useDismiss(open, close, ref);

    const toggle = () => {
        const box = ref.current?.getBoundingClientRect();
        if (box && !open) {
            // 384px wide, its right edge under the bell's, moved in if that leaves the window.
            const width = Math.min(384, window.innerWidth - 16);
            const left = Math.min(Math.max(8, box.right - width), window.innerWidth - 8 - width);
            setPlace({ width, left: left - box.left, right: "auto" });
        }
        setOpen((o) => !o);
    };

    return (
        <div ref={ref} className="relative">
            <button
                type="button"
                onClick={toggle}
                aria-label="View notifications"
                aria-expanded={open}
                className={cx(
                    "relative flex h-9 w-9 items-center justify-center rounded-full transition-colors duration-100",
                    open ? "bg-brand-ink text-white" : "bg-fill text-ink-2 hover:bg-fill-2 hover:text-ink",
                )}
            >
                <Bell className="h-4 w-4" aria-hidden />
                {feed.unread > 0 ? (
                    <span className="absolute -right-1 -top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-highlight-ink px-1 text-[10px] font-semibold tabular-nums text-white ring-2 ring-canvas">
                        {feed.unread > 9 ? "9+" : feed.unread}
                    </span>
                ) : (
                    feed.flagged > 0 && <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-highlight" aria-hidden />
                )}
            </button>
            {open && <NotificationPanel onClose={close} onUnreadChange={feed.setUnread} style={place} />}
        </div>
    );
}
