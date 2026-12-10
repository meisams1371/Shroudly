# Agent Operating Rules for Shroudly

## Mission
Improve this repository in small, verifiable steps. Act as an autonomous engineering contributor, not as a release manager. Prefer correctness, safety, maintainability, and cross-platform behavior over the size of a change.

## Repository boundaries
- Work only in the task branch provided by the orchestrator. Never push directly to `main`.
- Do not modify upstream repositories or infer that this fork is authorized to publish upstream.
- Keep each task narrowly scoped. Inspect the existing implementation and relevant documentation before editing.
- Do not make unrelated formatting, dependency, version, or generated-file changes.
- Do not introduce fake test results, placeholder implementations, invented product behavior, or undocumented external dependencies.

## Approval-required actions
Never perform these actions without explicit human approval:
- Merge a pull request, push to `main`, create a release or tag, publish installers/artifacts, or distribute a build.
- Change signing/notarization credentials, secrets, repository permissions, branch protection, CI permissions, or deployment configuration.
- Change live network/proxy/DNS settings on a user's machine, access private customer data, or call production services in a way that changes their state.
- Add paid services, paid APIs, new metered providers, or dependencies that create material recurring costs.
- Change the public product claims, privacy/security promises, or legal/compliance statements without evidence and review.

## Product and safety invariants
- Shroudly is cross-platform software. Consider Windows, macOS, Linux, Android, and other supported targets before changing shared code.
- Preserve safe restoration of the user's previous system proxy/network settings on stop, crash, logout, and failure. Never weaken fail-safe cleanup.
- Advanced packet-level behavior must remain opt-in or follow the existing explicit permission flow. Do not silently elevate privileges.
- Do not weaken encrypted-DNS validation, certificate/security checks, or network error handling to make tests pass.
- Do not log browsing destinations, credentials, tokens, private keys, or sensitive user data.
- Do not add a claim that a site/service is reachable in a country or network unless the repository contains reproducible evidence for that claim.

## Engineering workflow
1. Read the relevant code, tests, and docs. Identify affected platforms and failure modes.
2. Write a short plan and inspect the current branch/status before editing.
3. Make the smallest complete change. Add or update tests for behavior changes.
4. Run relevant checks. Prefer deterministic unit/build checks before external network tests.
5. Review the final diff for accidental changes, secrets, generated files, and unrelated edits.
6. Open or update a draft pull request with a clear summary and test evidence. Do not merge it.

## Known project commands
Use the repository's current `package.json` and toolchain as the source of truth. At the time these instructions were written, it defines:
- `npm ci`: install the lockfile-pinned dependencies (also runs the declared postinstall hook).
- `npm run build:core`: build the native C engine for the current host; requires a supported C compiler.
- `npm run test:core`: run the native engine's deterministic C test suite; requires `make` and a C compiler.
- `npm run check:translations`: validate translations and generated polkit data.
- `npm run build`: build the Next.js application and fix output paths.
- `npm run verify`: run native build, translation checks, and application build.
- `npm run test:net`: run network integration tests. These can be time-consuming and depend on external network conditions; run them only when relevant to the task and report their scope and limitations.

Do not claim a command passed unless it was actually executed and its exit status was observed. If a toolchain or environment is unavailable, state that explicitly instead of skipping silently.

## Pull request requirements
Every PR should include:
- What changed and why.
- Relevant files or modules affected.
- Exact commands run and their outcomes.
- Platforms considered and any platform not tested.
- Risks, known limitations, and follow-up work.
- A note that no release, deployment, or merge was performed.

Keep the PR in draft until a human reviewer is satisfied.
