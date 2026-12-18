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

The look: a navy frame holding the sidebar, and the page on one white
rounded panel inside it. Bold ink titles, a row of flat tinted **stat tiles**
under the header, grey pill controls that turn navy when chosen, and orange
for the page's one main action. Filters stay out of the way: a search, at most
three quick pills, and an **All filters** panel that opens only when asked.
The system font. Flat and opaque, always.

Ask of every element: *would a careful human designer at Apple, Stripe or
Linear have put this here?* If it is only there to look "modern", delete it.

---

## 1. Banned (AI-slop list)

None of these ship. No exceptions for "just this one hero".

| Banned | Do instead |
|---|---|
| Gradients of any kind: backgrounds, text, buttons, borders, icons | One flat colour from the palette |
| Glows, coloured shadows, `shadow-*-500/30`, neon rings | 1px border. Shadow only on floating layers and raised controls (§4) |
| Glassmorphism: `backdrop-blur`, translucent cards over colour, "vibrancy" sidebars | Opaque surface + border. Apple-style never means blur here |
| Indigo / violet / fuchsia as a theme colour | The brand blue and orange (§2b) |
| Rainbow status colours (a different hue per category) | Neutral by default; colour only for status that needs action |
| Cards inside cards inside cards | One container level. Group with spacing and a divider |
| Every block in a rounded card with a shadow | Most content sits on the page. Borders only where they separate |
| Hero sections, big icon-in-a-circle feature grids, "✨" | Plain heading + one sentence saying what the page does |
| `font-black`, `uppercase tracking-[0.2em]` on everything | 700 for page titles, band titles and stat values; 600 elsewhere; sentence case everywhere |
| Emoji as icons; icons on every label and button | Lucide icon only when it adds meaning or saves space |
| Pill badges with filled saturated backgrounds as status labels | Small text + 8px dot, or a flat tinted tag. Only a selected filter capsule fills with the accent |
| Entrance animations, staggered fades, bouncing, `animate-pulse` decoration | Instant render. 120ms colour/opacity transitions on interaction only |
| Big rounded corners on cards (`rounded-3xl`, `rounded-2xl` on anything but the ink band and the app panel) | Pill controls, 12px containers and tiles, 14px sheets, 16px ink band and app panel |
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
| `--color-canvas` | `#FFFFFF` | Surfaces: cards, sheets, menus |
| `--color-sunken` | `#F5F5F7` | The app ground behind cards; sheet footers; read-only fields |
| `--color-fill` | `#EFEFF2` | Filled inputs, segmented tracks, neutral capsules, ghost hover |
| `--color-fill-2` | `#E5E5EA` | Hover on `fill`; switch track when off |
| `--color-line` | `#E5E5EA` | All borders and dividers (hairlines) |
| `--color-line-strong` | `#D2D2D7` | Hovered borders, group separators in dense tables |
| `--color-ink` | `#1D1D1F` | Primary text, headings |
| `--color-ink-2` | `#48484D` | Secondary text, descriptions |
| `--color-ink-3` | `#6E6E73` | Labels, metadata, placeholders (still ≥ 4.5:1 on white) |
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
- **Stat tiles are the one place for soft colour.** The row of tiles under a
  page header may use flat tints: `highlight-tint` (peach) for the money
  figure, `brand-tint` for the second, `sunken` for the rest; `ok-tint` only
  for a figure that is good news. One row per page, never elsewhere, never a
  different hue per tile beyond these.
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
  page's main call to action (`Button variant="cta"`, filled `highlight-ink`
  for 4.9:1 white text), the active step number, a count on the ink band, the
  unread dot. Never on a status badge (that is `warn`).
- **The ink band** (`InkBand`): `brand-ink` ground, 16px radius, white type.
  One per page, for the block that frames it: the stats strip or the context
  bar. Tiles on it are `brand-ink-2`; the selected tile turns white. Buttons
  on it are `onInk` (`brand-ink-2`) and the one `cta`.
- Orange text never sits on `brand` blue (1.9:1). On blue, orange is a shape
  (a bar, a dot), and text is white or `on-brand`.
- Blue fills a whole band or a whole control. It is never a tinted wash over a
  photo or another colour.

---

## 3. Type

The system font: `font-apple` (SF Pro on Apple devices, Geist Sans elsewhere).
IDs, codes and money use the same face with `tabular-nums`, so digits line up
without a typewriter look. Mono is for code only.

| Role | Size / line | Weight | Notes |
|---|---|---|---|
| Display (showcase only) | 48–64 / 1.05 | 600 | Hero headline. `tracking-[-0.02em]` |
| Page title | 30 / 36 | 700 | One per page. `tracking-[-0.025em]` |
| Sheet / drawer title | 17–20 / 24–28 | 600 | |
| Section title | 15–17 / 24 | 600 | |
| Body | 14 / 20 | 400 | App default |
| Prose (long reading) | 15 / 24 | 400 | Max width 65ch |
| Small / meta | 13 / 18 | 400 | `ink-2` or `ink-3` |
| Column label | 12 / 16 | 500 | Sentence case, `ink-3`. Uppercase only for showcase eyebrows (§9) |

- Hierarchy is size **and** colour together: a title is `ink` 600; its
  description is `ink-2` 400. Never two bold lines stacked.
- 700 only for page titles, band titles and stat values. Never `font-black`.
- Never set `font-family` on `body` to Arial (the current `globals.css` does;
  new layouts set `font-apple` explicitly until it is removed).

---

## 4. Space, shape, depth

- **4px grid.** Use 4, 8, 12, 16, 24, 32, 48, 64. Nothing in between.
- Inside a component: 8–12. Between related blocks: 16–24. Between sections: 48.
- Radius: `8px` controls (button, input, tag, menu row), `12px` containers
  (card, stat tile, menu, popover, filters panel), `14px` sheets (modal,
  drawer), `16px` the ink band and the app panel. `rounded-full` for avatars,
  status dots, switches, close buttons and filter capsules.
- Surfaces: the page sits on the white app panel inside the navy frame.
  Tables and lists sit in white `rounded-xl` cards with a 1px `line` border.
  One level of card; never a card inside a card.
- Borders: 1px `line`. Inputs have no border at rest (they are filled).
- Shadows, all neutral black, never tinted:
  - `shadow-thumb`: raised controls only: buttons, the segmented thumb, the
    switch knob.
  - `shadow-float`: menus, popovers, toasts.
  - `shadow-window`: sheets and drawers, and the app window on a showcase page
    (§9).
  Cards in the page flow have no shadow.

---

## 5. Page anatomy

Every page in the app has the same skeleton, in this order:

```
┌──────────────────────────────────────────────────────────┐
│ Breadcrumb (13px, ink-3)                                  │
│ Page title (30/700)          [Secondary] [Primary] (bell) │
│ One sentence: what this page is for (ink-2)               │
├──────────────────────────────────────────────────────────┤
│ Stat tiles: [Collected ▬▬▬] [Outstanding] [Overdue] [Held]│
├──────────────────────────────────────────┬───────────────┤
│ [Search……] [Status ▾][Campus ▾][Class ▾] [⚙ All filters 2]│ All filters   │
│ (Unpaid ×) (North Campus ×)  Clear all        41 of 79   │ (only when    │
├──────────────────────────────────────────┤  opened)      │
│ Content: table / form / detail            │               │
├──────────────────────────────────────────┤               │
│ Footer: pagination or totals              │               │
└──────────────────────────────────────────┴───────────────┘
```

- **The frame.** A `brand-ink` frame holds the sidebar (brand, the signed-in
  user, modules with the open module's pages, sign out) and one white panel,
  16px radius, inset 12px, that the page scrolls in, with a right sidebar
  slot a page's filters panel docks into. No top bar: the page header carries
  the breadcrumb, the actions and the notifications bell.
- **One primary action per page**, top right. Everything else is secondary or
  lives in the row / toolbar.
- Content max width: 1200px for tables, 720px for forms, 65ch for prose.
- Page padding: 32px desktop, 16px mobile.
- Detail views open in a right-hand drawer (480–640px), floating 8px in from
  the frame, so the list keeps its context. Modals are only for confirmations
  and short single-purpose forms.
- Tabs sit under the page header, pill style (§6), and change the URL.

---

## 6. Components

**Button**: a pill, 36px tall (28px in dense tables), 16px horizontal padding,
13px / 600.
- CTA: `highlight-ink` with white text. The page's one main action.
- Primary: `bg-accent text-white`, hover darkens 8%. Confirms inside sheets.
- Secondary: `fill` with `ink` text, hover `fill-2`.
- Ink: `brand-ink` with white text, for a toggled-on toolbar button.
- Ghost: no fill, `ink-2`, hover `fill`.
- Destructive confirm: `bg-bad text-white`, only inside a confirmation.
- Disabled: 50% opacity **and** a `title` saying why.

**Input / select**: 32px, 8px radius, filled `fill`, no border. Focus turns it
white with a 1px `accent` border and a 3px `accent` ring at 20% (the system
focus ring; solid, never blurred). Selects show the ⇅ chevrons. Label above, 13px/500 `ink`; help text below, 12px
`ink-3`. Every input has a visible label and its unit (see memory rule).

**Filters (multi-select, per CLAUDE.md Rule 1)**: a data page never shows
every filter at once. Its toolbar is one row:
- **Search** first: a 36px grey pill.
- **At most three quick pills**, the filters people use most (`FilterDropdown`).
  A pill is labelled with its own name (`Campus`, `Campus: North`,
  `Class · 2`): `fill` at rest, `brand-ink` with white text when set. It opens
  a checklist menu: a checkbox and a count per value, grouped when the values
  have groups (Primary, Middle, O Level) with "Select all" per group, a find
  box once the list passes eight, and Clear / Done in a `sunken` footer.
- **All filters** (`AllFiltersButton`) last: white with a hairline, `brand-ink`
  while open, an orange badge counting the filter groups that are set. It
  opens the **filters panel** (`FiltersPanel`): a flat `brand-tint` block,
  300px, docked as the app panel's right sidebar (full height, 12px in from
  its edges, scrolling on its own while the page scrolls beside it), holding
  every filter, the quick ones included. Short lists are checklists with counts (`CheckList`); two or three
  important values are big toggles (`ToggleTiles`); longer value sets are
  small pills (`ChoicePills`); dates are labelled fields. Changes apply as they
  are made; there is no Apply button. The panel is closed until opened, is
  remembered per page, and slides over the page when there is no room beside
  the table.
- Under the toolbar, **chips** (`FilterChips`): one removable chip per chosen
  value, "Clear all", and the row count on the right ("41 of 79 vouchers").

The pills and the panel change the same state, so they always agree. Each
option's count is what picking it would show, given the other filters. Empty
means all. State round-trips through the URL in the app (the portfolio's
fixtures keep it in memory).

**Stat tile** (`StatCard`): a flat tinted block, 12px radius, no border or
shadow. Label 13/500 `ink-2`, figure 26/700, an optional orange progress bar
on a white track, and a note at the foot in `ink-2`. A figure that needs
action takes `bad`. A tile that filters the page is a button: hover draws a
hairline, chosen draws a 2px `brand-ink` outline. Four to a row at most.

**Table**: the workhorse.
- Inside a white card. Header row white, 12px sentence-case labels in `ink-3`,
  1px bottom border.
- Rows 48px (40px dense), 1px `line` divider, hover `sunken`. No zebra stripes.
- Text left, numbers right in `tabular-nums`, dates in one format
  (`12 Mar 2026`).
- Selected row: `accent-soft` background and a 2px accent bar on the left.
- Row actions are ghost icon buttons revealed on hover, plus always reachable
  from a `…` menu for touch.

**Status**: `● Paid` — 8px dot in the status colour, label in `ink-2`. When a
status needs action, the label itself takes the colour.

**Tabs**: pills, like filters: `fill` at rest, `brand-ink` when active, a
count beside the label (orange when active). Two-way choices inside a form
stay a segmented control (grey track, white raised thumb).

**Sheets (modal, drawer)**: 14px radius, `shadow-window`, backdrop black at
25% with no blur. Title 17px (modal) or 20px (drawer); a round grey close
button top right; actions in a footer on `sunken`, primary on the right.

**Empty state**: one line saying what is missing and one action. Distinguish
"nothing matches your filters" (offer Clear) from "nothing here yet" (offer
Create) from "still typing / loading".

**Loading**: skeleton rows the shape of the content, static grey, no shimmer.
Buttons that submit show a spinner and keep their width.

**Toasts**: bottom-right, white 12px-radius card with `shadow-float`, one line
and a status dot. Errors say what to do next.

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
