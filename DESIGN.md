# DESIGN.md — TAFSync design language

Read this before touching any UI. It is the contract for how TAFSync looks and
behaves. Like `CLAUDE.md`, these are rules, not taste: if a screen breaks one,
the screen is wrong.

The reference implementation is `app/portfolio/`. When in doubt, copy what it
does.

---

## 0. The one idea

TAFSync is a tool people use all day to move money and records. It should feel
like a well-made instrument, not a landing page: quiet, dense where the work is
dense, obvious where the work is risky. Hierarchy comes from **type, spacing and
alignment**. Never from colour, effects or decoration.

Ask of every element: *would a careful human designer at Stripe, Linear or
GitHub have put this here?* If it is only there to look "modern", delete it.

---

## 1. Banned (AI-slop list)

None of these ship. No exceptions for "just this one hero".

| Banned | Do instead |
|---|---|
| Gradients of any kind: backgrounds, text, buttons, borders, icons | One flat colour from the palette |
| Glows, coloured shadows, `shadow-*-500/30`, neon rings | 1px border. Shadow only on floating layers (§4) |
| Glassmorphism: `backdrop-blur`, translucent cards over colour | Opaque surface + border |
| Indigo / violet / fuchsia as a theme colour | The brand blue and orange (§2b) |
| Rainbow status colours (a different hue per category) | Neutral by default; colour only for status that needs action |
| Cards inside cards inside cards | One container level. Group with spacing and a divider |
| Every block in a rounded card with a shadow | Most content sits on the page. Borders only where they separate |
| Hero sections, big icon-in-a-circle feature grids, "✨" | Plain heading + one sentence saying what the page does |
| `font-black`, `uppercase tracking-[0.2em]` on everything | Weight 600 max for headings; uppercase only for 11px column labels |
| Emoji as icons; icons on every label and button | Lucide icon only when it adds meaning or saves space |
| Pill badges with filled saturated backgrounds | Small text + 6px dot, or a 1px-bordered tag |
| Entrance animations, staggered fades, bouncing, `animate-pulse` decoration | Instant render. 120ms colour/opacity transitions on interaction only |
| Big rounded corners (`rounded-2xl`, `rounded-3xl`) | 6px controls, 8px containers |
| Centered everything | Left-aligned text; numbers right-aligned |
| Stock copy ("Seamlessly manage…", "Unlock insights") | Say what the thing does, in the words staff use |
| Fake data that looks fake ("John Doe", "Lorem ipsum", 123-456) | Realistic, plausible fixtures |

If you catch yourself reaching for an effect to make a screen "pop", the
problem is hierarchy. Fix the hierarchy.

---

## 2. Colour

One neutral ramp, one accent, four status colours. That is the whole palette.
Tokens live in `app/globals.css` under `@theme`.

| Token | Value | Use |
|---|---|---|
| `--color-canvas` | `#FFFFFF` | Page background |
| `--color-sunken` | `#F7F7F6` | Table headers, code, read-only fields, sidebars |
| `--color-line` | `#E7E7E4` | All borders and dividers |
| `--color-line-strong` | `#D4D4D0` | Input borders, hovered borders |
| `--color-ink` | `#1A1A19` | Primary text, headings |
| `--color-ink-2` | `#55554F` | Secondary text, descriptions |
| `--color-ink-3` | `#78786F` | Labels, metadata, placeholders (still ≥ 4.5:1 on white) |
| `--color-accent` | `#255A94` | Links, primary button, focus ring, selected state |
| `--color-accent-soft` | `#EEF3F9` | Selected row / selected tab background |
| `--color-ok` | `#1F7A45` | Paid, done, active |
| `--color-warn` | `#A35B12` | Partial, pending, needs attention |
| `--color-bad` | `#B42318` | Overdue, error, destructive |
| `--color-info` | `#255A94` | Issued, in progress (same as accent) |

Each status colour has a `-tint` (`ok-tint`, `warn-tint`, `bad-tint`) for
diff rows and settled/failed backgrounds. Tints are flat fills, never
translucent overlays.

Rules:
- **90% of every working screen is neutral.** Accent marks the one thing to do
  or the thing that is selected. If three things on a screen are blue, two are
  wrong.
- Status colour goes on a **dot or the text**, not a filled pill. Tints are for
  whole rows or blocks (a diff line, a settled month), not for badges.
- Destructive buttons are neutral until hover/confirm; the confirm step is red.
- No dark mode work until the light theme follows this file.

## 2b. Brand colour

TAFSync's brand is the school blue and the orange from the logo. Use them with
confidence, but flat: solid fills, never gradients, never glows.

| Token | Value | Use |
|---|---|---|
| `--color-brand` | `#255A94` | Hero bands, primary buttons, the selected item |
| `--color-brand-ink` | `#0F2A47` | App sidebar, dark sections, display headings on tint |
| `--color-brand-ink-2` | `#183A60` | Hover / active item on `brand-ink` |
| `--color-brand-line` | `#2A4E77` | Borders on `brand-ink` |
| `--color-brand-tint` | `#EEF3F9` | Page bands, selected rows, avatar backgrounds |
| `--color-on-brand` | `#C9D9EC` | Body text on `brand` / `brand-ink` (≥ 4.5:1) |
| `--color-on-brand-2` | `#8FA8C6` | Labels on `brand-ink` |
| `--color-highlight` | `#D56637` | Orange: markers, bars, the active site tab, one key figure |
| `--color-highlight-ink` | `#B4521F` | Orange **text** on white (5:1). Never put `highlight` text on white |
| `--color-highlight-tint` | `#FCEEE7` | Background behind an orange marker or step number |

- **Orange is a highlight, not a status.** One orange thing per region: the
  active tab underline, a step number, the current month. Never on a status
  badge (that is `warn`), never on a button.
- Orange text never sits on `brand` blue (1.9:1). On blue, orange is a shape
  (a bar, a dot), and text is white or `on-brand`.
- Blue fills a whole band or a whole control. It is never a tinted wash over a
  photo or another colour.

---

## 3. Type

Geist Sans for UI, Geist Mono for IDs, codes, money in tables and anything a
person compares digit by digit. Always `tabular-nums` on numbers that line up.

| Role | Size / line | Weight | Notes |
|---|---|---|---|
| Display (showcase only) | 48–64 / 1.05 | 600 | Hero headline. `tracking-[-0.02em]` |
| Page title | 24 / 32 | 600 | One per page. `tracking-tight` |
| Section title | 16 / 24 | 600 | |
| Body | 14 / 20 | 400 | App default |
| Prose (long reading) | 15 / 24 | 400 | Max width 65ch |
| Small / meta | 13 / 18 | 400 | `ink-2` or `ink-3` |
| Column label | 11 / 16 | 500 | Uppercase, `tracking-wide`, `ink-3`. The only uppercase |

- Hierarchy is size **and** colour together: a title is `ink` 600; its
  description is `ink-2` 400. Never two bold lines stacked.
- Never use weight 700+ in the app. Never `font-black`.
- Never set `font-family` on `body` to Arial (the current `globals.css` does;
  new layouts set `font-sans` explicitly until it is removed).

---

## 4. Space, shape, depth

- **4px grid.** Use 4, 8, 12, 16, 24, 32, 48, 64. Nothing in between.
- Inside a component: 8–12. Between related blocks: 16–24. Between sections: 48.
- Radius: `6px` controls (button, input, tag), `8px` containers (panel, modal).
  `rounded-full` only for avatars and status dots.
- Borders: 1px `line`. Inputs `line-strong`.
- Shadow: exactly one, for things that float above the page (menu, popover,
  modal, drawer): `shadow-float`. Nothing in the page flow has a shadow. The
  only other shadow is `shadow-window`, for an app window laid over a hero band
  on a showcase page (§9). Shadows are neutral black, never tinted.

---

## 5. Page anatomy

Every page in the app has the same skeleton, in this order:

```
┌──────────────────────────────────────────────────────────┐
│ Breadcrumb (13px, ink-3)                                  │
│ Page title (24/600)                      [Primary action] │
│ One sentence: what this page is for (ink-2)               │
├──────────────────────────────────────────────────────────┤
│ Toolbar: [Search……………] [Filter ▾][Filter ▾]  Clear   n rows│
├──────────────────────────────────────────────────────────┤
│ Content: table / form / detail                            │
│                                                            │
├──────────────────────────────────────────────────────────┤
│ Footer: pagination or totals                              │
└──────────────────────────────────────────────────────────┘
```

- **One primary action per page**, top right. Everything else is secondary or
  lives in the row / toolbar.
- Content max width: 1200px for tables, 720px for forms, 65ch for prose.
- Page padding: 32px desktop, 16px mobile.
- Detail views open in a right-hand drawer (480–640px) so the list keeps its
  context. Modals are only for confirmations and short single-purpose forms.
- Tabs sit under the page header, underline style (§6), and change the URL.

---

## 6. Components

**Button**: 32px tall (28px in dense tables), 12px horizontal padding, 6px radius,
13–14px / 500.
- Primary: `bg-accent text-white`, hover darkens 8%. One per view.
- Secondary: white, 1px `line-strong`, `ink` text.
- Ghost: no border, `ink-2`, hover `sunken`.
- Destructive confirm: `bg-bad text-white`, only inside a confirmation.
- Disabled: 50% opacity **and** a `title` saying why.

**Input / select**: 32px, 1px `line-strong`, 6px radius, white. Focus: 2px
`accent` ring, no glow. Label above, 13px/500 `ink`; help text below, 12px
`ink-3`. Every input has a visible label and its unit (see memory rule).

**Filter (multi-select, per CLAUDE.md Rule 1)**: a secondary button showing
`Label` or `Label · 2`; opens a checklist popover. Empty means all. A single
"Clear" ghost button appears when any filter is set. State round-trips through
the URL.

**Table**: the workhorse.
- Header row `sunken`, 11px uppercase column labels, 1px bottom border.
- Rows 40px (36px dense), 1px `line` divider, hover `sunken`. No zebra stripes.
- Text left, numbers right in mono `tabular-nums`, dates in one format
  (`12 Mar 2026`).
- Selected row: `accent-soft` background and a 2px accent bar on the left.
- Row actions are ghost icon buttons revealed on hover, plus always reachable
  from a `…` menu for touch.

**Status**: `● Paid` — 6px dot in the status colour, label in `ink-2`. When a
status needs action, the label itself takes the colour.

**Tabs**: text tabs, 14px/500, `ink-3` → `ink` when active, 2px accent
underline on the active one. No pill tabs, no boxed tabs.

**Empty state**: one line saying what is missing and one action. Distinguish
"nothing matches your filters" (offer Clear) from "nothing here yet" (offer
Create) from "still typing / loading".

**Loading**: skeleton rows the shape of the content, static grey, no shimmer.
Buttons that submit show a spinner and keep their width.

**Toasts**: bottom-right, neutral, one line. Errors say what to do next.

---

## 7. Motion

- Allowed: colour, background and opacity transitions, 120ms ease-out, on
  hover/focus/press. Drawers and popovers may slide/fade in 150ms.
- Not allowed: entrance animations, scroll-triggered effects, parallax,
  counters that count up, looping animation, framer-motion for decoration.
- Respect `prefers-reduced-motion`: drop the drawer slide.

---

## 8. Writing

- Sentence case everywhere: "Generate voucher", not "Generate Voucher".
- Use the school's words: *voucher, fee head, arrears, GR number, campus,
  section*. Never invent a nicer synonym.
- Buttons are verbs that say exactly what happens: "Release to parents",
  not "Submit".
- Confirmations state the consequence and the count: "Delete 3 vouchers?
  Their fee heads go back to Not issued."
- No exclamation marks. No "Oops". No marketing adjectives.

---

## 9. Showcase surfaces

Login, the portfolio (`app/portfolio/`), release notes and anything shown to
people outside the school are *showcase* surfaces. They may be louder than the
working app, within these rules:

- **Full-bleed solid bands.** A hero in `brand` with white text, a section in
  `brand-ink`, a band in `brand-tint`. One band colour per section. No
  gradients, no patterns, no noise textures, no blobs.
- **Display type.** One display headline per page (48–64px). Below it, the
  normal scale.
- **The app window.** Product shots are the real UI running live inside a
  window frame (title bar, URL, the `brand-ink` sidebar). It may overlap the
  band above it and carries `shadow-window`. Never a static screenshot, never
  a fake 3D tilt.
- **Eyebrows.** A 12px uppercase label in `highlight-ink` above a section
  title. On `brand-ink` it may be `highlight`. On `brand` blue it is `on-brand`
  beside an orange bar.
- **Data stays fictional.** Showcase pages never call the API. Every name and
  number is a fixture that looks real but is not.

---

## 10. Review checklist

Before a UI change is done, every box is true:

- [ ] Nothing from §1 is on the screen (`grep -E "gradient|backdrop-blur|shadow-.*/|font-black|rounded-(2|3)xl|indigo|violet|fuchsia"` returns nothing new).
- [ ] The page follows §5: breadcrumb, title, one sentence, one primary action.
- [ ] At most one accent-coloured and one orange thing per region.
- [ ] Numbers right-aligned and tabular; money formatted the same everywhere.
- [ ] Every filter is multi-select, empty = all, in the URL (CLAUDE.md Rule 1).
- [ ] Search hits a server-side `search-simple` endpoint (CLAUDE.md Rule 2).
- [ ] Every input has a label and unit; every disabled control says why.
- [ ] Empty, loading and error states exist and read differently.
- [ ] Works at 375px wide: the table scrolls horizontally, the toolbar wraps.
- [ ] Keyboard: everything focusable, visible focus ring, Esc closes overlays.

---

## Further reading

The rules above draw on these community ban lists and on how Stripe, Linear and
GitHub build dense tools:

- [Anti AI-slop ban list](https://github.com/Laith0003/ux-skill/wiki/Anti-AI-slop-ban-list)
- [Refero: anti AI slop](https://raw.githubusercontent.com/referodesign/refero_skill/f78b4eccf112d7a179b92afeafdd7e8684560ac2/references/anti-ai-slop.md)
- [Plain+ design](https://spinchange.github.io/vulture-nest/plain-plus-design.html)
- *Refactoring UI* (Wathan & Schoger): hierarchy through weight, colour and space
