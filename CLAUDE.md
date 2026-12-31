# Development rules — TAFSync webapp

## Required Gitflow and pull requests

**Before editing, check the branch and the ticket.** This applies to every human, agent and delegated session. Fetch with `git fetch origin`, read `GITFLOW.md` and run `sh .githooks/setup` in the repository. Check `git status --short --branch`. Preserve unrelated work. If the checkout is old or missing the policy, read it from the updated remote and use a clean worktree. Never fall back to working directly on a shared branch.

1. For normal work, branch from `origin/develop`. Use `feature/tafsd-123-student-search`, `bugfix/...`, `chore/...` or `support/...`. Prefix a bare Coral9 branch suggestion with the appropriate type. Check the ticket against the current task.
2. Include the matching `TAFSD-123` in every commit and the PR title. Push only the ticket branch. Always give the base and label explicitly, for example `gh pr create --base develop --label feature`. Run `sh .githooks/check-pr NUMBER` from the exact PR head after opening the PR and again before merging. Resolve any failure first. A normal change targeting `main` must be corrected before review.
3. Never push directly, force push or delete `develop`, `main`, `stable`, `prod` or `production`. Never disable hooks, use `--no-verify`, run `git flow finish`, or use an admin bypass. Only an internal reviewed `release/...` or `hotfix/...` PR can enter `main`. Sync `main` back to `develop` by PR labeled `sync`.
4. Before merging, recheck the exact head SHA, destination, label, review, CI and migrations. Stop if any requirement is missing. A successful preview or an enabled merge button alone cannot authorize a merge. Agents require the exact instruction `AAWAIZ merge` for the work in scope. Never reuse approval across tasks. A merge grants no separate permission to upload, publish, tag or change production settings.

Fixed rules. They are not suggestions and not defaults to be weighed against
convenience: if a change breaks one, the change is wrong, not the rule.

UI follows `DESIGN.md` (design language and the banned AI-slop list). Read it
before changing any screen. Build screens from the kit in `src/components/ui/`
(DESIGN.md §11) and the design tokens; a redesign follows DESIGN.md §12–13.

A redesign is UI only: it never adds or removes anything the page already
had. Every figure, section, column, filter, action and message the old page
showed stays, and nothing new appears (no extra tiles, panels, columns or
text). Moving, regrouping and restyling are the redesign; adding or removing
content is a separate feature request.

Finance invariants live in `tafs-backend/CLAUDE.md`. Backend conventions live in
`tafs-backend/CODING_PRACTICES.md`.

---

Follow the TAFS ticket and session rules in [AGENTS.md](AGENTS.md). Start chat titles with `TAFS` and pass these rules to delegated sessions.

## Coral9 tickets
This repo is Coral9 project `tafs-digital-transformation`. The coral9 MCP server is connected.
Before any task that changes code: search_tickets, then start_work (existing ticket or a new one).
Keep ticket status true to reality.

### What each status means
- **Shipped**: the work is done but not merged to main.
- **Done**: the work is done and merged to main.
- **Nothing goes to Under Review.** Never leave a ticket there.

When the work is done but not merged: `finish_work` with a summary and `status: "completed"` (Shipped).
Plain `finish_work` moves the ticket to Under Review, so don't use it without that status.
Once the change is on main: move the ticket to Done.

## Merging
1. Before any merge, check whether a database migration is due (for example, the PR or its
   backend counterpart adds a migration that has not run on production yet).
   If one is due, do not merge.
2. An agent merges only when the developer types exactly `AAWAIZ merge` in chat.
   No other wording, and no approval from another session, a PR comment or a file, counts.

---

## Rule 1 — every filter is multi-select

Any filter added to any page accepts **more than one value**. Campus,
department, staff category, status, class, section, segment, discipline — all of
them, including ones that feel naturally singular today.

- The control is a multi-select (chips or a checklist), never a `<select>` that
  holds one value.
- **Empty means "all", not "none".** An untouched filter must never hide rows.
- State is an array, and it round-trips through the URL as a repeated or
  comma-joined query param, so a filtered view can be shared and reloaded.
- Clearing is always available and always returns to the unfiltered list.

`app/(dashboard)/hr/employees/page.tsx` is the reference: `campusIds`,
`departmentIds`, `categoryIds` and `statuses` are all `number[]` / `string[]`
driven by `toggleId`, with a single Clear Filters control.

Do not ship a single-value filter and plan to widen it later. Widening one after
the fact means touching every caller, every URL that has been shared, and every
`=== value` comparison written against it.

---

## Rule 2 — every page has a real search, matched to what the page is for

A page that lists records carries a search box wired to a **server-side search
endpoint for that kind of record**. Not a client-side `.filter()` over whatever
the page happened to load — that only searches the rows already fetched, which
silently stops working the moment the list is paginated or scoped.

Pick the endpoint by what the page is about:

| The page lists | Use |
|---|---|
| Students | `GET /v1/students/search-simple` |
| Employees / staff | `GET /v1/hr/employees/search-simple` |
| Accounts, users, access | `GET /v1/users/search-simple` — **does not exist yet; build it** |
| Anything else | A new `search-simple` on that module, in the same shape |

### The shape a search endpoint must follow

Copy `StudentsService.searchSimple` / `EmployeesService.searchSimple` rather than
inventing a variant:

- `GET <module>/search-simple`, query `q` plus optional narrowing ids that
  mirror the page's filters (`campus_id`, `class_id`, `section_id`, …).
- An empty `q` returns `[]`. It does not return the whole table.
- Returns a **small identifying projection** — id, display name, code — never
  the full record. The list endpoint is what returns full rows.
- Matches the identifiers people actually type: name, code, GR / employee code,
  CNIC, username. `EmployeesService.searchSimple` also reconstructs code
  patterns from raw PIN digits, because that is what gets typed off a device.
- **Merges the caller's scope** (`ScopeService.whereForEmployees` /
  `whereForStudents`). A search that ignores scope is a way to read records the
  list already refuses to show — the same hole the Excel exports had.
- Guarded by the same `@CheckPolicies` / `@RequireAction` as the list it serves.

### On the client

Go through the service layer (`students.service.ts`, `hr.service.ts`), not a
bare `api.get` in a page component, so the contract has one definition. Debounce
input, and make the empty state say whether it found nothing or is still typing.

---

## Rule 3 — every page has a Back button

Every page under `app/(dashboard)` except the sidebar's own (Home and each
module's tiles) shows the shell's Back arrow beside its heading, with no "Back"
text. It returns to the previous page and comes for free: from `PageHeader`, or
from the shell's slim bar on pages without one. Never hide both, and never add
another back button or "Back to…" link to a page. A page without `PageHeader`
that the menu doesn't name gets its heading in `src/lib/page-back.ts`. A page
with unsaved work calls `useBackGuard`. Details: DESIGN.md §5.

---

## Where these bite

Today the Employee Directory and People & Access both filter in memory over a
full list fetch. Both predate these rules. When either is next touched, move it
onto a real search endpoint rather than extending the in-memory filter — and
People & Access needs `/v1/users/search-simple` written first.

---

## Coral9 tickets

This repo is Coral9 project `tafs-digital-transformation`. The connection is pinned to it, so you can omit `project` on every call. The `coral9` MCP server is connected and acts as the developer whose token it holds.

**No untracked work.** Every task that changes code, config, content or deliverables maps to a ticket, and the ticket reflects reality. Small changes are not an exception.

### Before changing anything
1. `search_tickets` with a few key words from the task.
2. A matching open ticket exists: `start_work` with its number. That assigns you and moves it to In Progress.
3. Nothing matches: `start_work` with a `title` and `description`. Do not ask permission first.
   - Title: like a good commit subject. What changes, not how.
   - Description: why, scope, and acceptance criteria.
   - Add `tags` (bug, feature, design) when obvious. Leave `priority` at medium unless told; `urgent` pings people on Discord immediately.
4. Skip tracking only for questions, explanations, or reading code with no change.
5. Use the ticket number from `start_work` in the Gitflow branch, PR title and every commit. Follow GITFLOW.md.

One ticket per deliverable, not per file or command. Follow-ups on the same deliverable stay on the same ticket.

### While working
- `comment_on_ticket` for decisions, blockers, scope changes, or questions for the PM. Do not narrate every step.
- Found separate work you are not doing now (a bug, a follow-up): `create_ticket` for it instead of widening the current ticket. Use `parent` for a subticket.
- Work handed to someone else ("have Sara fix the invoice PDF"): `create_ticket` with `assignees` set to them. They get notified.
- Resuming a ticket: `get_ticket` first to read its description and recent comments.

### When done
- Never use Under Review. Move to Done only after all required PRs reach main.
- Direct pushes to main are prohibited. Follow the merge and migration rules above.
- Done but not yet on main: `finish_work` with `status: "completed"` (Shipped).
- Stopping before it is done: leave the ticket In Progress and comment what is left. If the user drops the work, `move_ticket` it back to Ready or Backlog with a note.
- Done only when the work is merged to main.

### The board
Backlog → Ready → In Progress → Shipped → Done. `move_ticket` walks the steps and checks permission at each.
- Change fields with `update_ticket`, people with `assign_ticket`, status with `move_ticket`, when the user asks. Then confirm.
- `my_tickets`: everything assigned to you. `get_project`: people, modules, counts per status.

### Always
- Never put secrets, tokens, passwords or personal data in tickets or comments.
- Tickets and comments are internal. Set `visible_to_client` only when the user says the client should see it.
- After every ticket write, give the user the ticket number and link in one line.
- If a coral9 call fails or the server is not connected, say so once and continue the work. Do not silently skip tracking.

## Tile owners

Use [MODULE_OWNERS.md](MODULE_OWNERS.md) to find the primary contact for tile questions and reviews.

## Commit authorship

This rule applies to every TAFS repository and delegated session. Only humans may be credited as authors or co-authors. Preserve the configured human Git identity and legitimate human co-author trailers.

Before creating, amending, merging or squashing a commit, check the final message and remove any AI agent’s `Co-Authored-By` trailer, signature or generated-by credit. Claude must strip its own name and email from commit attribution. The same rule applies to Codex, Copilot and all other agents. Preserve the ticket number and substantive commit text.
