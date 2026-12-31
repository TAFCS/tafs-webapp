## Required Gitflow and pull requests

**Before editing, check the branch and the ticket.** This applies to every human, agent and delegated session. Fetch with `git fetch origin`, read `GITFLOW.md` and run `sh .githooks/setup` in the repository. Check `git status --short --branch`. Preserve unrelated work. If the checkout is old or missing the policy, read it from the updated remote and use a clean worktree. Never fall back to working directly on a shared branch.

1. For normal work, branch from `origin/develop`. Use `feature/tafsd-123-student-search`, `bugfix/...`, `chore/...` or `support/...`. Prefix a bare Coral9 branch suggestion with the appropriate type. Check the ticket against the current task.
2. Include the matching `TAFSD-123` in every commit and the PR title. Push only the ticket branch. Always give the base and label explicitly, for example `gh pr create --base develop --label feature`. Run `sh .githooks/check-pr NUMBER` from the exact PR head after opening the PR and again before merging. Resolve any failure first. A normal change targeting `main` must be corrected before review.
3. Never push directly, force push or delete `develop`, `main`, `stable`, `prod` or `production`. Never disable hooks, use `--no-verify`, run `git flow finish`, or use an admin bypass. Only an internal reviewed `release/...` or `hotfix/...` PR can enter `main`. Sync `main` back to `develop` by PR labeled `sync`.
4. Before merging, recheck the exact head SHA, destination, label, review, CI and migrations. Stop if any requirement is missing. A successful preview or an enabled merge button alone cannot authorize a merge. Agents require the exact instruction `AAWAIZ merge` for the work in scope. Never reuse approval across tasks. A merge grants no separate permission to upload, publish, tag or change production settings.

Follow the repository’s AGENTS.md and GITFLOW.md for tracking, authorship, release checks and permissions.
