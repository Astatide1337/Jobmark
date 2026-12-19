---
name: verify-jobmark
description: Prove a Jobmark change in local Chromium with Demo User, disposable PostgreSQL and before/after Playwright evidence.
---

Run from the repository root as a non-root user on Linux with Bash, Node 22, npm, Git, tar,
curl, OpenSSL and PostgreSQL 16 server tools. Put `initdb` and `pg_ctl` on PATH (on Debian,
`export PATH="/usr/lib/postgresql/16/bin:$PATH"`). Leave loopback ports 55439 and 3179 free.
Use an absolute TMPDIR outside the checkout with space for node_modules and a Next build.

### Prepare and diagnose

Use the environment's installed tools if already provisioned. Otherwise, in a clean checkout
without credentials, run `npm ci` and `npx playwright install --with-deps chromium`.
Do not source production settings or copy a database. Run this one command for a readiness check:

```bash
bash .agents/skills/verify-jobmark/check.sh doctor
```

Each invocation copies tracked and non-ignored working files (including current edits) and
installed dependencies to a private temporary directory. It excludes root dotenv files, clears
inherited app settings, creates a password-protected cluster, applies migrations and launches
Next development on http://127.0.0.1:3179 with disposable auth settings.

Expect **App ready** (live endpoint and Demo sign-in page), **Database ready** (ready endpoint queries Postgres)
and **Chromium ready** (actual launch and close). A failure exits nonzero. For startup or
migration errors check the printed directory's init.log, postgres.log, migrations.log and
app.log. Check for occupied ports and missing server tools. For browser failures reinstall
the matching Chromium and OS dependencies. If Next cannot load Google Fonts, check network
access or start the local font server referenced by your environment's
`NEXT_FONT_GOOGLE_MOCKED_RESPONSES` fixture. Stop that server when finished if you started it.
Fix setup before judging a feature.

### Drive and compare

Run the following before editing, then repeat after editing. Each run includes the doctor.
The default checks sign-in and saving a note through a reload.

```bash
bash .agents/skills/verify-jobmark/check.sh
```

For another flow, pass its quoted Playwright title fragment from [FEATURES.md](../../../FEATURES.md)
as the sole argument, e.g. `bash .agents/skills/verify-jobmark/check.sh 'archives a project'`.
Use `'.*'` for all tests. The existing Playwright config and `e2e/support/auth.ts` drive real
Chromium, select **Continue as Demo User**, and complete first-run confirmation. Keep new
assertions tied to a visible result. Use marked E2E data only.

Record the two printed **Evidence** paths as before and after. Compare doctor.txt and checks.txt
for the same test titles, assertion failures and totals. Quote sanitized results and exit status
in the PR. Failure screenshots, videos and traces live under results/. Keep all evidence outside
Git and never publish raw logs, cookies or traces.

### Cleanup

Let the command finish or press Ctrl-C. Playwright closes its browser and the exit trap stops
the local Next process and its own cluster, then removes the working copy and database.
Confirm **Cleanup complete**. After comparing results delete only the printed temporary
directories. Never stop an unrelated server to free a port.
