// Date inputs produce YYYY-MM-DD. Leave missing fields to each flow's own required checks.
export function voucherDateError({ issueDate, dueDate, validityDate }: {
    issueDate: string;
    dueDate: string;
    validityDate?: string;
}) {
    if (issueDate && dueDate && dueDate < issueDate) return "Due date cannot be before the issue date.";
    if (dueDate && validityDate && validityDate < dueDate) return "Validity date cannot be before the due date.";
    return null;
}
