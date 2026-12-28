# DESIGN.md — TAFSync design language

Read this before touching any UI. It is the contract for how TAFSync looks and
behaves. Like `CLAUDE.md`, these are rules, not taste: if a screen breaks one,
the screen is wrong.

Three things keep every screen consistent, and a redesign uses all three:

1. **This file**: the rules, the page recipes (§12) and the revamp steps (§13).
2. **The kit** in `src/components/ui/` (import from `@/components/ui`): every
   control, tile, filter and sheet described here, built once (§11). A page
   composes the kit and the tokens; it does not restyle its own buttons.
3. **The tokens** in `app/globals.css` (§2): the only colours a page uses.

Pages already built this way, to copy from: Home, a module's tiles
(`/dashboard`), Vouchers, Single Voucher Issuance (`/fee-challan`), Student
Overrides (`/studentwise-fees`), Activity Logs and People & Access. The
portfolio (`app/portfolio/`) shows the same screens on made-up data, inside
the target frame (§5).

---

## 0. The one idea

TAFSync is a tool people use all day to move money and records. It should feel
like a well-made instrument, not a landing page: quiet, dense where the work is
dense, obvious where the work is risky. Hierarchy comes from **type, spacing and
alignment**. Never from colour, effects or decoration.

The look: a light grey frame holding the sidebar, and the page on one white
rounded panel inside it. Bold ink titles, a row of flat tinted **stat
tiles** under the header, grey pill controls that turn navy when chosen, and
orange for the page's one main action. Filters stay out of the way: a search, at most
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
| `--color-brand` | `#255A94` | Issued, in progress (same as accent) |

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
- No dark mode work until the light theme follows this file. The app is
  forced light, so a redesigned page drops every `dark:` class.
- **Tokens only.** A redesigned page uses no raw palette classes (`zinc-`,
  `slate-`, `gray-`, `blue-`, `emerald-`, `rose-`, `amber-`…). §13 maps the
  common ones.

## 2b. Brand colour

TAFSync's brand is the school blue and the orange from the logo. Use them with
confidence, but flat: solid fills, never gradients, never glows.

| Token | Value | Use |
|---|---|---|
| `--color-brand` | `#255A94` | Hero bands, primary buttons, the selected item |
| `--color-brand-ink` | `#0F2A47` | Dark sections (the ink band), display headings on tint |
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

## 2c. The frame

The app and the portfolio's mini ERP share one frame (§5): a light grey
ground with the sidebar on it, and the page in a white panel. Two shades, so
the outside and the inside read apart. Never navy or any blue.

| Token | Value | Use |
|---|---|---|
| `--color-frame` | `#F3F3F6` | The ground behind the sidebar and around the page panel; the phone bar and the drawer |
| `--color-frame-2` | `#E8E8ED` | Hover on sidebar rows, the menu button and Sign out |

- On the frame: text `ink`, secondary text `ink-2` (`ink-3` is only just
  4.5:1 on `frame`).
- **The logo sits straight on the frame**, with the wordmark beside it: no
  tile, card or pill behind it (the PNG is transparent). Top of the sidebar,
  the phone bar and the drawer alike.
- The open sidebar row is a white card (`canvas`, `shadow-thumb`) with `ink`
  text and a `brand` icon; the signed-in user's card is white with a 1px
  `line`.
- The page panel is `canvas` with a 1px `line` border.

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
- Surfaces: the page sits on the white app panel inside the grey frame (§2c).
  Tables and lists sit in white `rounded-xl` cards with a 1px `line` border.
  One level of card; never a card inside a card.
- Borders: 1px `line`, inputs included (white with a hairline, §6).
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
│ (←) Page title (30/700)      [Secondary] [Primary] (bell) │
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

- **The frame.** A light grey `frame` (§2c) holds the sidebar (brand, the signed-in
  user, modules with the open module's pages, sign out) and one white panel,
  16px radius, inset 12px, that the page scrolls in, with a right sidebar
  slot a page's filters panel docks into. No top bar: the page header carries
  the breadcrumb, Back, the actions and the notifications bell. The portfolio and
  the working app (`app/(dashboard)/layout.tsx`) both run in this frame.
  - The app's sidebar never lists a module's pages: it is Home and one item
    per module, and picking a module opens its tiles page. The portfolio's
    opens the module's pages under it.
  - **Every page but the sidebar's own has a Back arrow** beside its heading,
    icon only, to the page the person came from; with none (a link opened in a
    new tab) it goes to the page above. Home and the module tiles pages have
    none. It belongs to the shell (`BackButton`), so a page never adds its own
    back button or "Back to…" link.
  - Back and the bell belong to the shell and reach the page through
    `PageChromeContext`. `PageHeader` puts Back before the title and the
    bell last in the actions row. A page
    that renders its header only once data is in calls `useClaimPageChrome()`
    at the top. Pages not yet on the kit get a slim bar at the top of the
    panel instead, with Back, the page's name and the bell; it goes away by itself
    when a page moves onto `PageHeader`.
  - The docking slot (`SideSlotContext`) takes no room until a page's filters
    panel opens in it.
  - On desktop the sidebar folds to a 72px icon rail and back, in the app
    and the portfolio alike. A click on its empty grey space toggles it;
    links, buttons and the user card keep their own job
    (`data-sidebar-keep`). The grey shows a pointer, and a round handle on
    the sidebar's edge appears on hover and on keyboard focus: it is the
    keyboard way. Folding slides, 200ms (§7), with every icon held on one
    column 36px in, so only the labels move. On the rail, labels fade into
    tooltips and stay for screen readers; the portfolio's open-module pages
    fold away until it unfolds. The choice is kept per browser
    (`tafs_sidebar_collapsed`, and `tafs_portfolio_sidebar_collapsed` for
    the full-screen mini ERP); a case-study window always opens unfolded.
    The phone drawer never folds.
- **One primary action per page**, top right. Everything else is secondary or
  lives in the row / toolbar.
- Content max width: 1200px for tables, 720px for forms, 65ch for prose.
- Page padding: 32px desktop, 16px mobile.
- Detail views open in a right-hand drawer (480–640px), floating 8px in from
  the frame, so the list keeps its context. Modals are only for confirmations
  and short single-purpose forms.
- Tabs sit under the page header, pill style (§6), and change the URL.

### On phones and tablets

Every page works from 375px wide up. Write Tailwind mobile first (the base
class is the phone, then `sm:` 640, `md:` 768, `lg:` 1024, `xl:` 1280).

- **The frame.** Below `md` the sidebar folds away, in the app and the
  portfolio alike: a slim grey bar (menu button, the brand, the user's
  initials) sits above the white panel, which runs full width with only its
  top corners rounded. The menu button opens the sidebar as a grey drawer.
  The page gets the full width less 16px each side (343px at 375).
  The filters panel docks only when the content row is 1080px or wider;
  otherwise it opens as a sheet over the page.
- **No sideways scroll on the page.** Only a table or wide grid scrolls
  sideways, inside its own `overflow-x-auto` box, with a `min-w-[…]` on the
  table so its columns keep their width.
- **Columns stack.** A side column or two-panel row becomes one column below
  the width where both really fit (usually `lg` or `xl`); the side column
  goes after the main content unless it holds the step's main action.
- **Toolbars wrap.** The search takes its own row on a phone; quick filters
  and buttons wrap under it. Nothing has a fixed width wider than 343px on a
  phone: `w-full sm:w-[…]`.
- **Forms go to one column** on a phone (`grid-cols-1 sm:grid-cols-2`), in
  sheets too. Sheets are full width with a little margin; their padding drops
  from 24px to 16px.
- **Rows keep the name readable.** When a row has a name and several things
  on its right, the secondary things wrap under the name on a phone, or the
  least important one hides below `sm`.
- **Touch.** Nothing is reachable only by hover: a control that appears on
  hover is always shown on touch screens (`pointer-coarse:opacity-100`).
- **The title** is 24px on a phone, 30px from `sm`.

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

**Input / select** (`inputCls`, `Select`): 36px, 8px radius, white with a 1px
`line` border (`line-strong` on hover), so it reads on white and on a tinted
panel alike. Focus turns the border `brand` with a 3px `brand` ring at 20%
(solid, never blurred). Selects show the ⇅ chevrons. Label above
(`FieldLabel`, 12px/500 `ink-2`); help text below, one line, 12px `ink-3`.
Every input has a visible label and its unit. Inline grid cells are the one
exception: borderless until hover (`fill`) or focus (the ring).

**Filters (multi-select, per CLAUDE.md Rule 1)**: a data page never shows
every filter at once. Its toolbar is one row:
- **Search** first: a 36px grey pill.
- **At most three quick pills**, the filters people use most (`FilterPill`).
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
  every filter, the quick ones included, in `FilterGroup` blocks. Short lists are checklists with counts (`CheckList`); two or three
  important values are big toggles (`ToggleTiles`); a short set of short
  labels (sections) is checkboxes in columns (`CheckGrid`); a long or
  secondary list (classes, departments, years, student status) is a
  dropdown field (`MultiSelect`): white, 36px, "Any class" when empty and the
  picks when set, opening the same checklist as the toolbar's filter pills,
  so it still takes several values. Mix them so the panel reads as a short
  form: the filters people use most stay visible, the long lists fold into
  dropdowns. Dates are labelled fields. No pills inside the panel: they read
  as a wall of buttons. Pills belong to the toolbar's quick filters and to
  tabs. A group with a dropdown drops `FilterGroup`'s "Any …" note, since
  the field already says it. Changes apply as they
  are made; there is no Apply button. The panel is closed until opened, is
  remembered per page, and slides over the page when there is no room beside
  the table.
- Under the toolbar, **chips** (`FilterChips`): one removable chip per chosen
  value, "Clear all", and the row count on the right ("41 of 79 vouchers").

The pills and the panel change the same state, so they always agree. Each
option's count is what picking it would show, given the other filters. Empty
means all. The page owns the state as arrays and round-trips it through the
URL as comma-joined params (`serializeIds` in
`src/components/filters/filter-params.ts`); the portfolio keeps it in memory.
Wrap the toolbar and content in `FilterLayout` and keep the panel's open state
with `useFiltersPanel("<page>")`. The legacy field-style `FilterDropdown` in
`src/components/filters/` stays for forms and older pages; a redesigned list
page uses `FilterPill`.

**Stat tile** (`StatCard`): a flat tinted block, 12px radius, no border or
shadow. Two sizes, picked by what the page is for:
- `size="lg"` on overview pages only (Home, a module's tiles page): label
  13/500 `ink-2`, figure 26/700, an optional orange progress bar on a white
  track, and a note at the foot in `ink-2`.
- `size="sm"`, the default, on every working page (Vouchers, Student
  Overrides, Single Voucher Issuance, Activity Logs, People & Access, and
  any other page that is not an overview): label 12/500, figure 18/700 with
  its note on the same line (it wraps under on a narrow tile), a thinner
  bar. The figures sit above the work instead of in front of it.

A figure that needs action takes `bad`. A tile that filters the page is a
button: hover draws a hairline, chosen draws a 2px `brand-ink` outline. Four
to a row at most.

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
25% with no blur. Esc closes; a click on the backdrop closes too, except on a
sheet holding a form (`closeOnBackdrop={false}`), where a stray click must not
throw away what was typed. Title 17px (modal) or 20px (drawer); a round grey close
button top right; actions in a footer on `sunken`, primary on the right.

**Settings block** (`Block` + `SettingRow`): a white card with a small
`brand-tint` icon tile and a title; each rule is one row with its name, one
short hint, and its control (`Switch`, `Segmented`, an amount) on the right.
This replaces paragraphs of explanation and rows of checkboxes.

**State line** (`StatusPill`): where a draft or record stands, as pills in one
line under the tiles ("3 unsaved changes · Discard", "4 locked by vouchers",
"2025-2026 is settled"), instead of stacked info banners. `Banner` is kept for
a warning the person must act on, and is one or two lines.

**Steps**: a workflow with stages shows them as a strip of pills: done
`ok-tint` with a check, current `brand-ink` with an orange number, later ones
`fill`. A done step is clickable to go back.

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
- The sidebar fold (§5) slides its width and fades the labels, 200ms
  ease-out, and only when the person toggles it: a fold remembered from last
  time is there on load, never animated in. Icons hold still on one column.
- Not allowed: entrance animations, scroll-triggered effects, parallax,
  counters that count up, looping animation, framer-motion for decoration.
- Respect `prefers-reduced-motion`: drop the drawer slide and the fold's.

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
  window frame (title bar, URL, the grey-framed sidebar). It may overlap the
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

- [ ] Nothing from §1 is on the screen (`grep -E "gradient|backdrop-blur|blur-|drop-shadow|shadow-(md|lg|xl|2xl)|shadow-.*/|font-black|rounded-(2|3)xl|indigo|violet|fuchsia|animate-(ping|bounce)"` returns nothing new; `rounded-2xl` only on `InkBand` and the app panel).
- [ ] Tokens only: `grep -E "(bg|text|border|ring)-(zinc|slate|gray|neutral|stone|blue|sky|emerald|green|red|rose|amber|orange|yellow|teal|purple)-[0-9]|dark:"` on the page returns nothing.
- [ ] Built from `@/components/ui`; nothing the kit already has is restyled by hand.
- [ ] The page follows §5: breadcrumb, title, one sentence, one primary action.
- [ ] At most one accent-coloured and one orange thing per region.
- [ ] Numbers right-aligned and tabular; money formatted the same everywhere.
- [ ] Every filter is multi-select, empty = all, in the URL (CLAUDE.md Rule 1).
- [ ] Search hits a server-side `search-simple` endpoint (CLAUDE.md Rule 2).
- [ ] Every input has a label and unit; every disabled control says why.
- [ ] Empty, loading and error states exist and read differently.
- [ ] Works at 375px wide (§5 "On phones and tablets"): no sideways scroll on the page, the table scrolls in its own box, the toolbar wraps, columns stack, nothing hover-only.
- [ ] Keyboard: everything focusable, visible focus ring, Esc closes overlays.

---

## 11. The kit (`src/components/ui/`)

Import everything from `@/components/ui`. If a page needs something the kit
lacks, add it to the kit (with a line here) rather than styling it in the
page, so the next page gets it too.

| Need | Use |
|---|---|
| Page opening: Back, breadcrumb, title, one sentence, actions, tiles | `PageHeader` (`tiles` prop), breadcrumb from the nav by path (`crumbForPath`) |
| A headline figure | `StatCard` (`size="lg"` on Home and module tiles pages, small by default elsewhere; tones `peach`, `blue`, `neutral`, `green`; `progress`, `valueTone="bad"`, `onClick` + `active` to filter) |
| Any action | `Button` (`cta` once per page, `primary` in sheets, `secondary`, `ghost`, `ink`, `onInk`, `danger`); `buttonCls()` for a `Link`; `IconButton` for icon-only |
| Text, number, date fields | `inputCls`, `FieldLabel`, `Field`, `Select`, `Checkbox`, `Switch`, `Segmented` |
| An amount of money | `AmountInput` (scroll, arrow keys and spinners cannot change it) |
| A card | `Panel` (tables, lists), `Block` (titled card with icon tile), `SettingRow` (one rule) |
| The thing a page is about (a student, a run) | `InkBand` with `InkChip` facts and `onInk` buttons |
| Where things stand | `StatusPill` in a line; `Banner` only for a must-act warning |
| Status in a row | `Status` (dot + word), `Tag` for categories and adjustments |
| People | `Avatar` (`src` for their photo, initials without one), `initialsOf` |
| Nothing to show | `EmptyState` (icon, line, action) |
| Tables | `th` (`thNum` for money and counts), `td`, `num`, `rowCls` class constants inside a `Panel` |
| Toolbar | `SearchPill`, `FilterPill`, `AllFiltersButton`, `FilterChips` |
| Exporting a report | `ReportExport` from `@/components/reports/report-export`: Excel, CSV and PDF, each opening one dialog (columns, group by, A4 / A3). The columns and groups come from the server's report catalog (`tafs-backend/src/modules/report-export/report-catalog.ts`). A report page never builds or downloads a file itself; a unit test checks |
| Every filter | `FilterLayout`, `FiltersPanel`, `FilterGroup`, `CheckList`, `CheckGrid`, `MultiSelect`, `ToggleTiles`, `DateField`, `useFiltersPanel`, `toggleIn` (`ChoicePills` only outside the panel) |
| More actions than fit | `ActionMenu` (a "…" menu, on a row or in a header): the row keeps one button, the rest go in it |
| A list or controls needed now and then | `FoldPanel` (one line until opened) |
| Tabs | `Tabs` (pills, with counts) |
| Sheets | `Modal` (confirmations, short forms), `Drawer` (details, long forms), `CloseButton` |

Toasts stay `react-hot-toast`.

**Overriding a kit class.** Tailwind sorts utilities that set the same
property by name, not by the order you write them, and the app has no class
merger. So `cx(inputCls, "w-24")` stays full width and `cx(td, "text-[12px]")`
stays 13px. Use the size-less base (`inputBox` plus your own `h-`, `w-`, `px-`),
put the size on a wrapper or an inner span, or add a variant to the kit. Do not
reach for `!important`.

---

## 12. Page recipes

Pick the recipe by what the page is for. Each is built from the kit.

**List page** (Vouchers, Activity Logs, People & Access): `PageHeader` with
small tiles for the figures the page already showed (a tile that needs
action filters the list when clicked) → toolbar (search, ≤ 3 `FilterPill`, `AllFiltersButton`) →
`FilterChips` with the row count → the table in a `Panel` → pagination or
totals in the table footer. Every filter in the `FiltersPanel`. Row details
open in a `Drawer`.

**Workflow page** (Single Voucher Issuance): `PageHeader` → the steps stacked,
each a `Panel` with its number, name, one line and buttons. Once the subject is
picked it moves onto a white `Panel` (a student: photo, name, campus, C.C. #,
G.R. #, "Change student"), not an `InkBand`. A finished step gets a tick and folds to a read-only grid of
its settings with one "Edit" button. The last step lists one row per output (a
voucher per fee date) with its actions on the right. One `cta` at a time: the
button to the next step, then "Generate all".

**Record page** (Student Overrides): `PageHeader` with the save action as the
`cta` (count of unsaved changes on it) → the record on an `InkBand` (avatar,
name, ids, search and year on the band, facts as `InkChip`s) → the term
increment projection as one small tile (the only figure the old page showed
above the grid) → one line of `StatusPill`s for the draft → the editable grid
in a `Panel` with its own small toolbar in the card header → related lists (discounts, plans) as
`Panel`s side by side → rare or risky actions as small ghost buttons at the
very bottom.

*Exception, by the product owner's decision:* the Student Overrides fee grid
(the table itself and its totals footer, on the real page and the portfolio)
keeps its original look: Actions, # and Frequency columns, status chips,
"Rs." amount cells with a "Final" line, and the Records / Student / Total
Annual Charges footer. Don't restyle it to the kit, and don't flag it in an
audit. The panel around it and the rest of the page follow this file.

**Home**: the day's starting point, in this order:
1. `PageHeader`: today's date as the breadcrumb ("Friday, 18 December"), a
   greeting as the title ("Good morning, Aisha"), the role as the subtitle,
   and the role's main task as the `cta`.
2. Tiles: the figures "Needs you today" breaks down, for that role only.
3. **Shortcuts**: the role's common pages as one wrapping row of link
   capsules (white, hairline, a 24px `brand-tint` icon circle and the label),
   led by a small grey "Shortcuts" label. Not a grid of cards, which leaves
   empty cells when the role has fewer pages.
4. Two columns: **Needs you today** on the left, the side panel on the right
   (Activity for admins, open tickets for a principal; none for others).
   - *Needs you today* is one `Panel` grouped by kind (devices to check,
     cheques due, fee benefits to renew, students to promote…), the groups
     split by hairlines. Each group is an icon tile, its name with a grey
     count capsule, a one-line note, one link with an arrow, and its first
     three rows with "Show all n". The rows and "Show all" start under the
     group's name, not under its icon. Rows keep their own action (Done,
     open the student); a status is a `Status` word and its time sits apart
     in grey, so only the word takes the colour. The card's total count shows
     only when there is more than one kind. A kind with nothing waiting is
     left out; with nothing at all the card says "All clear". A source that
     failed to load is named at the foot, so an empty card never claims all
     clear falsely.
   - *Activity* is one `Panel` with a `Segmented` switch (Changes,
     Attendance) in its header, not big pill tabs on a band of their own.
     Each row is a 28px `Avatar`, "who did what to which" with the actor and
     the records in `ink`, the record numbers as one grey line ("#30200,
     #30199 and 19 more", never a row of chips), and the time on the right.
     "Open activity logs" is the footer. Healthy devices are not listed; the
     tile says "3 of 4", and only devices that need a look appear in Needs you
     today.

**Module tiles** (`/dashboard?module=…`): `PageHeader` with the module name
and tiles → the module's pages as white cards with a `brand-tint` icon tile,
name and one line, grouped under small headings.

---

## 13. Revamping a page

**A revamp is UI only. It never adds or removes anything the page already
had.** Everything the old page showed is still there afterwards: every
figure, section, column, filter, action, message and piece of information.
Nothing new appears either: no figures, tiles, panels, columns, filters,
actions or text the old page did not have, even when they would help. Moving,
regrouping, restyling and shortening wording are the revamp; adding or
removing content is a feature change and needs its own ask.

1. Read this file, CLAUDE.md (Rules 1 and 2) and the nearest recipe's page.
2. Keep every behaviour: API calls, permission checks, URL params and their
   format, keyboard handling, loading and error states. A revamp changes how
   it looks, not what it does.
3. Swap the header for `PageHeader`, the figures the page already shows for
   small `StatCard` tiles (no tiles where the page had no figures), the
   filter bar for the toolbar + panel, buttons and fields for the kit's.
4. Shorten text, don't lose it: no explanatory paragraphs on screen. A hint
   is one line; anything longer goes into a `title` tooltip.
5. Replace raw palette classes with tokens and drop `dark:` classes:

| Old | Token |
|---|---|
| `bg-white` | `bg-canvas` |
| `bg-zinc-50`, `bg-gray-50`, `bg-slate-50` | `bg-sunken` |
| `bg-zinc-100` | `bg-fill` (hover `bg-fill-2`) |
| `border-zinc-100/200` | `border-line` |
| `border-zinc-300` | `border-line-strong` |
| `text-zinc-900/800` | `text-ink` |
| `text-zinc-700/600` | `text-ink-2` |
| `text-zinc-500/400` | `text-ink-3` |
| `bg-primary`, `text-primary`, `blue-600` | `bg-brand`, `text-brand` |
| `bg-blue-50`, `bg-primary/10` | `bg-brand-tint` |
| `emerald-*` / `green-*` | `ok`, `ok-tint` |
| `amber-*` | `warn`, `warn-tint` |
| `rose-*` / `red-*` | `bad`, `bad-tint` |
| `orange-*`, `secondary` | `highlight`, `highlight-ink`, `highlight-tint` |

6. If the page touches Employee Directory or People & Access, move its search
   onto the server first (CLAUDE.md "Where these bite").
7. Run §10, `tsc` and `eslint` on the page.

---

## Further reading

The rules above draw on these community ban lists and on how Stripe, Linear and
GitHub build dense tools:

- [Anti AI-slop ban list](https://github.com/Laith0003/ux-skill/wiki/Anti-AI-slop-ban-list)
- [Refero: anti AI slop](https://raw.githubusercontent.com/referodesign/refero_skill/f78b4eccf112d7a179b92afeafdd7e8684560ac2/references/anti-ai-slop.md)
- [Plain+ design](https://spinchange.github.io/vulture-nest/plain-plus-design.html)
- *Refactoring UI* (Wathan & Schoger): hierarchy through weight, colour and space
