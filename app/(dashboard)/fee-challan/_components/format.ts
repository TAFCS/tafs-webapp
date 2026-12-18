// Display helpers for Single Voucher Issuance: one date format ("12 Mar 2026")
// and one money format ("Rs 12,345") across the page.

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** Year, month (1-12) and day from "2027-01-10" or an ISO timestamp, without a timezone shift. */
function parts(d?: string | null) {
    const m = d ? /^(\d{4})-(\d{2})-(\d{2})/.exec(d) : null;
    return m ? { y: m[1], mo: Number(m[2]), day: Number(m[3]) } : null;
}

/** "10 Jan 2027". */
export function fmtDate(d?: string | null) {
    const p = parts(d);
    return p ? `${p.day} ${MON[p.mo - 1]} ${p.y}` : d || "—";
}

/** "10 Jan", for tight spots. */
export function fmtDay(d?: string | null) {
    const p = parts(d);
    return p ? `${p.day} ${MON[p.mo - 1]}` : d || "—";
}

/** "January 2027": the month a fee date bills. */
export function monthOf(d?: string | null) {
    const p = parts(d);
    return p ? `${MONTH[p.mo - 1]} ${p.y}` : d || "—";
}

/** "Jan 2027". */
export function shortMonthOf(d?: string | null) {
    const p = parts(d);
    return p ? `${MON[p.mo - 1]} ${p.y}` : d || "—";
}

/** "Rs 12,345" (keeps paisa when there are any). */
export function rs(n: number) {
    return `Rs ${n.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
}
