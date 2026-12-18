"use client";

import { useState } from "react";
import { TabAddSingle } from "./TabAddSingle";
import { TabAddRange } from "./TabAddRange";
import { TabDeleteSingle } from "./TabDeleteSingle";
import { TabDeleteRange } from "./TabDeleteRange";
import { useStudentFeesAccess } from "@/hooks/use-student-fees-access";
import { Drawer, EmptyState, Tabs } from "@/components/ui";

interface Props {
    isOpen: boolean;
    onClose: () => void;
}

type TabType = "add_single" | "add_range" | "delete_single" | "delete_range";

const ALL_TABS: { id: TabType; label: string; action: string }[] = [
    { id: "add_single", label: "Add on one date", action: "bulk_ops.add" },
    { id: "add_range", label: "Add across months", action: "bulk_ops.add" },
    { id: "delete_single", label: "Delete on one date", action: "bulk_ops.delete" },
    { id: "delete_range", label: "Delete across months", action: "bulk_ops.delete" },
];

export function BulkOperationsDrawer({ isOpen, onClose }: Props) {
    const [tab, setTab] = useState<TabType>("add_single");
    const access = useStudentFeesAccess();

    const tabs = ALL_TABS.filter((t) => access.can(t.action));

    // A filtered tab list needs a fallback: `tab` is state and can point at a
    // tab this user does not have, which would render nothing at all.
    const activeTab = tabs.some((t) => t.id === tab) ? tab : tabs[0]?.id;

    if (!isOpen) return null;

    return (
        <Drawer
            closeOnBackdrop={false}
            title="Bulk operations"
            subtitle="One fee head for many students. Each student is saved on its own; heads on a voucher are never deleted."
            onClose={onClose}
            width={720}
            tabs={tabs.length > 0 && activeTab ? <Tabs tabs={tabs.map((t) => ({ id: t.id, label: t.label }))} value={activeTab} onChange={setTab} /> : undefined}
        >
            {tabs.length === 0 ? (
                <EmptyState title="Nothing to run here">You can open bulk operations, but you may not add or delete fee heads in bulk.</EmptyState>
            ) : (
                <>
                    {activeTab === "add_single" && access.can("bulk_ops.add") && <TabAddSingle />}
                    {activeTab === "add_range" && access.can("bulk_ops.add") && <TabAddRange />}
                    {activeTab === "delete_single" && access.can("bulk_ops.delete") && <TabDeleteSingle />}
                    {activeTab === "delete_range" && access.can("bulk_ops.delete") && <TabDeleteRange />}
                </>
            )}
        </Drawer>
    );
}
