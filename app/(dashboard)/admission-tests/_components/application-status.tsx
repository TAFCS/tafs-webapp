import { Status, type Tone } from "@/components/ui";
import { APPLICATION_STATUSES, type ApplicationStatus } from "@/lib/admission-tests.service";

const TONE: Record<ApplicationStatus, Tone> = {
    BOOKED: "info",
    ABSENT: "warn",
    PASSED: "ok",
    FAILED: "bad",
    REGISTERED: "ok",
    CLOSED: "muted",
};

/** An application's status as a dot and a word. */
export function ApplicationStatusWord({ status }: { status: ApplicationStatus }) {
    return <Status tone={TONE[status]}>{APPLICATION_STATUSES.find((s) => s.id === status)?.label ?? status}</Status>;
}
