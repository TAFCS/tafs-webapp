# Gitflow and release procedure

## Start work

Run `git fetch origin` and `sh .githooks/setup` from a clean checkout containing this policy. The setup configures Gitflow and installs shared commit-msg and pre-push hooks for this clone and its worktrees. Repeat after hook changes. If another hook exists, chain both checks without removing the existing hook. On a fresh clone, track the integration branch with `git branch --track develop origin/develop` if missing.

    git switch -c feature/tafsd-123-student-search origin/develop
    git push -u origin HEAD
    gh pr create --base develop --title "TAFSD-123 Add student search" --label feature

The commit hook rejects detached HEAD, shared branches, untyped names and a missing or mismatched ticket. The push hook checks the destination ref, including deletions. Explicitly supply the PR base even if the repository defaults to main. After creating the PR, run `sh .githooks/check-pr NUMBER` from a checkout of the PR head with GitHub CLI and jq installed. It checks the live route, label, branch ticket and SHA without writing to GitHub. Recheck the exact revision before merging. Local hooks cannot control a merge on GitHub.

## Branch contract

| Source | Base | Purpose |
| --- | --- | --- |
| `feature/`, `bugfix/`, `chore/`, `support/` | `develop` | Normal delivery and integration |
| `release/` from a tested develop commit | `main` | Freeze a candidate. Only fixes, packaging and release notes during validation |
| `hotfix/` from the verified production revision | `main` | Isolated urgent fix with the same checks |
| `main` | `develop` | Bring release fixes back via a PR labeled `sync` |

Use `<type>/tafsd-<positive number>-<lowercase-hyphenated-slug>`. Use the same ticket in the title and commits. Apply the type as the PR label. The Gitflow workflow checks the route and title and adds the label. Internal main promotions use `sync`. Dependabot updates go to develop. Review the diff, tests, release dependencies, migration state and human authorship before merging. A failing check blocks agent merges. Follow the exact merge authorization in AGENTS.md. Never use direct pushes or local Gitflow finish commands to promote code.

GitHub rulesets are the server-side control. Local hooks are clone-specific and post-push audits only detect violations. Keep all repositories private where already private. On an eligible GitHub plan, require PRs without bypass, prohibit deletion and force pushes on shared branches, and enable the branch-name pattern from the hook. Check the active rules before claiming enforcement.
