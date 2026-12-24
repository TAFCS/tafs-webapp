"use client";

import { useState } from "react";
import { inputCls } from "@/components/ui";
import { staffAccess, toggle, type StaffRole, type Person } from "@/lib/subject-staff";

export function StaffListPicker({ role, options, selected, other = [], change, disabled = false }: {
    role: StaffRole; options: Person[]; selected: string[]; other?: string[];
    change: (ids: string[]) => void; disabled?: boolean;
}) {
    const [search, setSearch] = useState("");
    const query = search.toLowerCase().trim();
    const matches = options.filter(p => !selected.includes(p.id) && (p.name + " " + p.username).toLowerCase().includes(query));
    return <fieldset disabled={disabled} className="min-w-0 space-y-2">
        <legend className="font-medium capitalize text-ink">{role}s · {selected.length} selected</legend>
        <div className="flex flex-wrap gap-1">
            {selected.map(id => {
                const person = options.find(p => p.id === id);
                return <button type="button" key={id} onClick={() => change(toggle(selected, id))}
                    className="rounded-lg bg-brand-tint px-2 py-1 text-sm text-ink">
                    {person ? person.name + " (" + person.username + ")" : "Unavailable staff"} ×
                </button>;
            })}
        </div>
        <input className={inputCls} aria-label={"Search " + role + "s"} placeholder="Search name or username"
            value={search} onChange={e => setSearch(e.target.value)} />
        <div className="max-h-36 divide-y divide-line overflow-y-auto rounded-lg border border-line">
            {!matches.length && <p className="p-2 text-ink-3">No more matching staff in scope.</p>}
            {matches.map(p => {
                const status = staffAccess(p, role);
                const reason = other.includes(p.id) ? "Other role" : status === "blocked" ? "Unavailable" : "";
                return <label key={p.id} className="flex items-center gap-2 p-2 text-sm">
                    <input type="checkbox" checked={false} disabled={!!reason || selected.length >= 20}
                        onChange={() => change(toggle(selected, p.id))} />
                    <span className="min-w-0 break-words">{p.name} · {p.username}</span>
                    <span className="ml-auto text-xs text-ink-3">{reason || (status === "grant" ? "Needs access" : "")}</span>
                </label>;
            })}
        </div>
    </fieldset>;
}
