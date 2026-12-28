# TAFS project instructions

## Required Gitflow and pull requests

All contributors, agents and delegated sessions must follow [GITFLOW.md](GITFLOW.md). Install the local guard with `sh .githooks/setup`. Fetch first. Start normal work from `origin/develop` on `feature/tafsd-123-short-description`, `bugfix/...`, `chore/...` or `support/...`. Include the matching TAFSD ticket in the PR title and commits. Apply the branch type label and open a PR into `develop`.

Never push directly, force push or delete `develop`, `main`, `stable`, `prod` or `production`. Never bypass hooks or run `git flow finish`. Only a reviewed `release/...` or `hotfix/...` PR can promote to `main`. Sync main back to develop by PR. Agents need the exact instruction `AAWAIZ merge` and a cleared migration check before merging. A merge grants no separate authorization to upload, publish, tag or change production settings.

## Tile owners

Use [MODULE_OWNERS.md](MODULE_OWNERS.md) to find the primary contact for tile questions and reviews.

## Commit authorship

This rule applies to every TAFS repository and delegated session. Only humans may be credited as authors or co-authors. Preserve the configured human Git identity and legitimate human co-author trailers.

Before creating, amending, merging or squashing a commit, check the final message and remove any AI agent’s `Co-Authored-By` trailer, signature or generated-by credit. Claude must strip its own name and email from commit attribution. The same rule applies to Codex, Copilot and all other agents. Preserve the ticket number and substantive commit text.

## Coral9 status

These rules apply to every contributor, agent and delegated session in `tafs-digital-transformation`. They override the default Coral9 completion workflow.

- **Never put a TAFS ticket in Under Review (`under_review`), even temporarily.** Do not request that status through any tool or automation.
- Search Coral9 before starting a change. Use `start_work` and keep the ticket In Progress while work remains. Record blockers on the ticket.
- For finished work awaiting merge, including a finished draft PR, call `finish_work` with **`status: "completed"`** (Shipped) and a verification summary. Never omit the status. If the tool cannot set it explicitly, leave a comment and keep the current status.
- Once all required changes are on main, use `move_ticket` with `status: "done"` (Done). For a multi-repository ticket, check every required merge first.
- Check the returned status after every write. If your action accidentally put a ticket in Under Review, correct it immediately using the rules above. If a transition is blocked, report it without routing through Under Review.
- A ticket status never authorizes merging, pushing to main or deploying.

## Session names and coordination

Start every TAFS chat title with `TAFS` so the project is visible on mobile. Use `TAFS | Main Orchestrator` for the coordinating chat and `TAFS | <area> | <short task> | TAFSD-<number>` for work sessions. Omit the ticket suffix for questions without a ticket. Use a `tafs_` prefix for agent names that only accept identifiers.

Pass these rules and the ticket number to each delegated session. Coordinate ownership before editing shared files. Return the changes, checks, open blockers and PR links to the coordinating chat. For shared work, let the coordinator make the final ticket transition.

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

### The board
Backlog → Ready → In Progress → Shipped → Done.
- Change fields with `update_ticket`, people with `assign_ticket`, status with `move_ticket`, when the user asks. Then confirm.
- `my_tickets`: everything assigned to you. `get_project`: people, modules, counts per status.

### Always
- Never put secrets, tokens, passwords or personal data in tickets or comments.
- Tickets and comments are internal. Set `visible_to_client` only when the user says the client should see it.
- After every ticket write, give the user the ticket number and link in one line.
- If a coral9 call fails or the server is not connected, say so once and continue the work. Do not silently skip tracking.
