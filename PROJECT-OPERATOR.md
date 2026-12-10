# Zivard Project Operator

This repository hosts the first low-cost command bridge between ChatGPT, GitHub Actions, and Google's Jules coding agent.

## What it does
- A comment beginning with `/continue` on command PR #2 starts a Jules coding session, or sends a follow-up message to the active session for the selected repository.
- `/status` reports the latest Jules session for a selected repository.
- `/pause` prevents new scheduled sessions; an already-running session is not forcibly terminated. `/resume` re-enables scheduled sessions.
- A scheduled workflow checks four times per day and starts a Shroudly maintenance session only when the owner has not paused it and no session is already active.
- Jules runs in its own cloud VM and is instructed to create a separate pull request. It must not merge, release, deploy, change credentials, or perform paid actions.
- ChatGPT remains the project architect and reviewer: it chooses tasks, writes command comments, checks resulting PRs, and decides what to do next.

This does **not** make the current ChatGPT conversation a permanent background process. The coding work runs in Jules' cloud VM, so it can continue while the user's computer is off. ChatGPT resumes orchestration when the user returns or sends a new instruction.

## One-time setup
1. Open Jules and connect the selected repositories through its GitHub app.
2. Create a Jules API key in Jules Settings.
3. In this repository, open **Settings → Secrets and variables → Actions** and add the secret `JULES_API_KEY`. Never commit the key or paste it into source files.
4. Review and merge PR **#2** into the default branch. GitHub does not run workflows introduced only in an unmerged PR.
5. Use PR **#2** as the permanent command thread.

Jules' API is documented as alpha/experimental. Its published free plan currently lists 15 tasks per rolling 24 hours and 3 concurrent tasks; limits may change. The Shroudly workflow checks four times per day and can start at most four tasks per day, with no overlapping session for the same repository.

## Commands
Comment on merged command PR #2:

```text
/continue repo=meisams1371/Shroudly branch=main
Inspect the next priority from the roadmap, fix the highest-impact defect, add a regression test, and open a PR.

/status repo=meisams1371/Shroudly
/pause
/resume
```

Allowed target repositories are intentionally restricted in the dispatcher:
- `meisams1371/Shroudly`
- `meisams1371/Hamnava-Ai`
- `meisams1371/Zivard-AI-Platform`
- `meisams1371/domain-hunter-intelligence`

The first daily task is restricted to Shroudly as a controlled pilot. Add other projects only after they have repository-specific `AGENTS.md` instructions and their Jules source access is verified.

## Safety and verification
- The command workflow accepts comments authored by `meisams1371` on PR #2 only.
- It does not check out or execute code from comments.
- The Jules API key is read from GitHub Actions Secrets and is never printed.
- The dispatcher checks active sessions before starting a new one and sends follow-up instructions to an existing session instead of duplicating it.
- The scheduled workflow skips when paused, when Shroudly is not connected, when the key is missing, or when a session is already active.
- Jules is instructed to make isolated changes and open PRs, never merge or deploy.
- GitHub Actions performs no production deployment.
- Keep the first use limited to Shroudly until the end-to-end path is verified.
