"use client";

import { useState } from "react";
import { X, Plus, Trash2, Calendar, LayoutGrid, Info } from "lucide-react";
import { TabAddSingle } from "./TabAddSingle";
import { TabAddRange } from "./TabAddRange";
import { TabDeleteSingle } from "./TabDeleteSingle";
import { TabDeleteRange } from "./TabDeleteRange";
import { useStudentFeesAccess } from "@/hooks/use-student-fees-access";

interface Props {
    isOpen: boolean;
    onClose: () => void;
}

type TabType = "add_single" | "add_range" | "delete_single" | "delete_range";

export function BulkOperationsDrawer({ isOpen, onClose }: Props) {
    const [tab, setTab] = useState<TabType>("add_single");
    const access = useStudentFeesAccess();

    const ALL_TABS: { id: TabType; label: string; icon: any; color: string; action: string }[] = [
        { id: "add_single", label: "Add (Single)", icon: Plus, color: "text-ok", action: "bulk_ops.add" },
        { id: "add_range", label: "Add (Range)", icon: Calendar, color: "text-ok", action: "bulk_ops.add" },
        { id: "delete_single", label: "Delete (Single)", icon: Trash2, color: "text-bad", action: "bulk_ops.delete" },
        { id: "delete_range", label: "Delete (Range)", icon: LayoutGrid, color: "text-bad", action: "bulk_ops.delete" },
    ];
    const tabs = ALL_TABS.filter((t) => access.can(t.action));

    // A filtered tab list needs a fallback: `tab` is state and can point at a
    // tab this user does not have, which would render nothing at all.
    const activeTab = tabs.some((t) => t.id === tab) ? tab : tabs[0]?.id;
    const setActiveTab = setTab;

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 z-[100] bg-canvas flex flex-col h-screen overflow-hidden duration-500">
            {/* Header / Navbar */}
            <div className="px-8 py-6 border-b border-line flex items-center justify-between bg-canvas sticky top-0 z-20">
                <div className="flex items-center gap-6">
                    <button
                        onClick={onClose}
                        className="p-3 hover:bg-fill rounded-xl transition-all group"
                    >
                        <X className="h-6 w-6 text-ink-3 group-hover:text-ink transition-colors" />
                    </button>
                    <div>
                        <h2 className="text-3xl font-semibold tracking-tight text-ink">Bulk Operations</h2>
                        <div className="flex items-center gap-2 mt-1">
                            <span className="h-1.5 w-1.5 rounded-full bg-brand" />
                            <p className="text-xs font-semibold text-ink-3 italic">Global Fee Management System</p>
                        </div>
                    </div>
                </div>

                {/* Tabs Navigation in Header */}
                <div className="hidden lg:flex bg-fill p-1.5 rounded-xl border border-line">
                    {tabs.map((tab) => {
                        const Icon = tab.icon;
                        const isActive = activeTab === tab.id;
                        const isAdd = tab.id.startsWith("add");
                        return (
                            <button
                                key={tab.id}
                                onClick={() => setActiveTab(tab.id)}
                                className={`
                                    flex items-center gap-3 px-6 py-2.5 rounded-xl text-[11px] font-semibold transition-all
                                    ${isActive
                                        ? "bg-canvas text-ink shadow-float z-10"
                                        : "text-ink-3 hover:text-ink-2"
                                    }
                                `}
                            >
                                <div className={`
                                    p-1.5 rounded-lg transition-colors
                                    ${isActive
                                        ? (isAdd ? "bg-ok text-white" : "bg-bad text-white")
                                        : "bg-fill-2 text-ink-3"
                                    }
                                `}>
                                    <Icon className="h-3.5 w-3.5" />
                                </div>
                                <div className="flex flex-col items-start leading-none">
                                    <span className={`text-[11px] font-semibold mb-0.5 ${isActive ? (isAdd ? "text-ok" : "text-bad") : "text-ink-3"}`}>
                                        {isAdd ? "ADD" : "DELETE"}
                                    </span>
                                    <span>{tab.label.split(" (")[1].replace(")", "")}</span>
                                </div>
                            </button>
                        );
                    })}
                </div>

                <div className="flex items-center gap-4">
                    <div className="hidden sm:block text-right">
                        <p className="text-[12px] font-semibold text-line-strong">Transaction Mode</p>
                        <p className="text-[11px] font-semibold text-ok">Auto-Atomic per Student</p>
                    </div>
                </div>
            </div>

            {/* Content Area */}
            <div className="flex-1 overflow-y-auto bg-sunken custom-scrollbar">
                {/* Mobile Tabs */}
                <div className="lg:hidden px-6 py-4 border-b border-line flex gap-2 overflow-x-auto no-scrollbar">
                    {tabs.map((tab) => {
                        const isActive = activeTab === tab.id;
                        return (
                            <button
                                key={tab.id}
                                onClick={() => setActiveTab(tab.id)}
                                className={`px-4 py-2 rounded-xl text-[12px] font-semibold whitespace-nowrap transition-all ${isActive ? "bg-brand-ink text-white" : "text-ink-3 bg-fill"}`}
                            >
                                {tab.label}
                            </button>
                        );
                    })}
                </div>

                <div className="max-w-4xl mx-auto px-6 py-12">
                    <div className="bg-canvas border border-line rounded-xl p-8 md:p-12 duration-700">
                        {tabs.length === 0 ? (
                            <p className="text-sm font-semibold text-ink-3 text-center py-12">
                                You can open bulk operations, but you may not add or delete fee heads in bulk.
                            </p>
                        ) : (
                            <>
                                {activeTab === "add_single" && access.can("bulk_ops.add") && <TabAddSingle />}
                                {activeTab === "add_range" && access.can("bulk_ops.add") && <TabAddRange />}
                                {activeTab === "delete_single" && access.can("bulk_ops.delete") && <TabDeleteSingle />}
                                {activeTab === "delete_range" && access.can("bulk_ops.delete") && <TabDeleteRange />}
                            </>
                        )}
                    </div>
                </div>
            </div>

            {/* Footer */}
            <div className="px-8 py-4 border-t border-line bg-canvas flex items-center justify-between">
                <div className="flex items-center gap-4">
                    <div className="p-2 bg-fill rounded-xl">
                        <Info className="h-4 w-4 text-ink-3" />
                    </div>
                    <p className="text-[12px] font-medium text-ink-3 leading-tight max-w-md">
                        This operation affects the core <span className="text-ink-2 font-semibold">student_fees</span> table.
                        By confirming, you agree that each insert/delete is verified independently.
                        <b> Vouchers protect existing heads from deletion.</b>
                    </p>
                </div>
                <div className="flex gap-2">
                    <kbd className="px-2 py-1 bg-fill rounded border border-line text-[11px] font-semibold text-ink-3 tracking-tight">ESC TO EXIT</kbd>
                </div>
            </div>
        </div>
    );
}
