import type { Metadata } from "next";
import { History, Search, ShieldCheck } from "lucide-react";
import { CasePage } from "../../_components/case-page";
import { StudentDirectoryPage } from "../../_erp/pages/student-directory";

export const metadata: Metadata = { title: "Student directory" };

export default function Page() {
    return (
        <CasePage
            slug="student-directory"
            headline="Find any student, then see their whole record"
            lede="One search across every campus, filters that also find incomplete records, and a profile that keeps where a student has been as well as where they are now."
            meta={[
                ["Record", "9 tabs per student"],
                ["Filters", "11, all combinable"],
                ["Used for", "Every student, past and present"],
            ]}
            demo={<StudentDirectoryPage />}
            tryIt="Set Status to Left, open Waleed Asghar and change the status to Enrolled. Choose Reinstate or Readmit, then see the time away in Progression."
            problemTitle="A student's record is more than their current class."
            problem={
                <>
                    <p>
                        Students join, move up, leave, come back and graduate. Staff need the right child from whatever the parent has to hand: a name, a phone number or a G.R. number.
                    </p>
                    <p>They also need to know which records are missing something, before a missing guardian or device PIN causes a problem at the gate.</p>
                </>
            }
            steps={[
                ["Search what you have", "Name, C.C. #, G.R. #, phone, CNIC or guardian. When it isn't the name that matched, the card says what did."],
                ["Narrow it down", "Campus, class, section, status and more, each taking several values. What is set shows as a chip you can remove."],
                ["Audit the data", "Filters for missing guardians, families, houses and device PINs turn the directory into a to-do list."],
                ["Open the record", "Identity, placement, guardians, documents, biometrics and logs sit in tabs on one student."],
            ]}
            details={[
                {
                    icon: History,
                    title: "History is never overwritten",
                    body: "A status change closes one period and opens the next, so a student who left and came back shows the gap and the reason for it.",
                },
                {
                    icon: ShieldCheck,
                    title: "Reinstate or readmit",
                    body: "Reinstating keeps the old class, house and G.R. number. Readmitting starts fresh, with each new value suggested.",
                },
                {
                    icon: Search,
                    title: "Suggestions, not guesses",
                    body: "Enrolling fills in the next G.R. number, a section with room and the smallest house. Staff can change any of them.",
                },
            ]}
        />
    );
}
