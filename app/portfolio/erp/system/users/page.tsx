import type { Metadata } from "next";
import { PeopleAccessPage } from "../../../_erp/pages/people-access";

export const metadata: Metadata = { title: "People & Access" };

export default function Page() {
    return <PeopleAccessPage />;
}
