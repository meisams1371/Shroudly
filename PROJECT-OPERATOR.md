# Zivard Project Operator

This repository hosts the first low-cost command bridge between ChatGPT, GitHub Actions, and Google's Jules coding agent.

## What it does
- A comment beginning with `/continue` on the dedicated command issue can start one Jules coding session.
- The dispatcher resolves the exact GitHub repository from Jules' connected sources, then creates a Jules API session.
- Jules is asked to create a pull request automatically. It is not allowed to merge, release, deploy, change credentials, or perform paid actions.
- ChatGPT remains the project architect and reviewer: it chooses the next bounded task, writes the command, checks the resulting PR, and decides what to do next.

This does **not** make the current ChatGPT conversation a permanent background process. The coding work runs in Jules' cloud VM; ChatGPT resumes orchestration when the user returns or sends a new instruction.

## One-time setup
1. Open Jules and connect the selected repositories through its GitHub app.
2. Create a Jules API key in Jules Settings.
3. In this repository, open **Settings → Secrets and variables → Actions** and add the secret `JULES_API_KEY`. Never commit the key or paste it into source files.
4. Merge the reviewed dispatcher workflow into the default branch. The workflow file cannot process issue comments until GitHub sees it on the default branch.
5. Create or use the command issue and ask ChatGPT to post a `/continue` comment there.

Jules' API is currently documented as alpha/experimental. Its published free plan currently lists 15 tasks per rolling 24 hours and 3 concurrent tasks; limits may change.

## Command syntax
Comment on the command issue:

```text
/continue repo=meisams1371/Shroudly branch=main
Inspect the next priority from the roadmap, fix the highest-impact defect, add a regression test, and open a draft PR.
```

Allowed target repositories are intentionally restricted in the workflow:
- `meisams1371/Shroudly`
- `meisams1371/Hamnava-Ai`
- `meisams1371/Zivard-AI-Platform`
- `meisams1371/domain-hunter-intelligence`

Extend this allowlist only after reviewing a repository's access and instructions.

## Safety and verification
- The workflow only accepts commands authored by `meisams1371` on ordinary issues, not pull requests.
- It does not check out or execute code from issue comments.
- The Jules API key is read from GitHub Actions Secrets and is never printed.
- Jules is instructed to make isolated changes and open PRs, never merge or deploy.
- GitHub Actions performs no production deployment.
- Keep the first use limited to one repository until the end-to-end path is verified.
