/** TAFSD-510: the schedule editor's grid rows. Schedules are made on the page (TAFSD-524: no paste from Excel). */

export interface GridRow {
    key: string;
    date: string;
    time: string;
    cells: Record<number, string>;
    /** A class's own time, when it differs from the row's (TAFSD-525; TAFSD-690: every layout). */
    times?: Record<number, string>;
    /** TAFSD-658: a class's syllabus / component code, printed in the statement of entry's code column. */
    codes?: Record<number, string>;
}

export const newKey = () => Math.random().toString(36).slice(2);
