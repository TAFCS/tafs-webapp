import { redirect } from "next/navigation";

/**
 * TAFSD-749: the Admission Tests tile opens its Settings until the applications
 * list arrives in TAFSD-750, which takes this route over.
 */
export default function AdmissionTestsPage() {
    redirect("/admission-tests/settings");
}
