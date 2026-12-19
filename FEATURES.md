# Jobmark browser checks

Use the [verification skill](.agents/skills/verify-jobmark/SKILL.md) from the repo root.
Pass the quoted test filter in each section to `bash .agents/skills/verify-jobmark/check.sh`.
Each authenticated check signs in first. Use unique E2E markers for new records.

## Sign-in

The development provider starts a Demo User session. See `app/signin/page.tsx`,
`lib/auth.ts` and `e2e/support/auth.ts`. Filter `'development-only demo sign-in'`.

1. Open `/signin`. Expect **Welcome back** and **Continue as Demo User**.
2. Click that button. If **A quick confirmation before you begin** appears, select each
   checkbox and click **Confirm and continue**.
3. Expect `/dashboard` and a Good morning, afternoon or evening greeting.

## Capture (dashboard)

The signed-in home shows recent notes and navigation. See `app/dashboard/page.tsx` and
`components/dashboard/dashboard-shell.tsx`. Filter `'navigates the authenticated shell'`.

1. On `/dashboard`, verify the greeting and **Capture** marked as the current page in Main navigation.
2. Click **Projects**. Expect `/projects`, the Projects heading and Main navigation.
3. Return to `/dashboard` and repeat with **Reviews**. Expect `/reports` and the Reviews heading.

## Save a note (log an activity)

Capture records work as an activity. See `components/dashboard/quick-capture-view.tsx`
and `app/actions/activities.ts`. Filter `'creates a note from Capture'`.

1. On `/dashboard` fill `textarea[name="content"]` with a unique E2E sentence.
2. Click **Save note**. Expect **Note saved.** and the exact sentence in Recent notes.
3. Reload the page and verify the sentence is still visible.

## Projects

Projects organize work and can be archived. See `app/projects/page.tsx`,
`components/projects/project-list.tsx` and `app/actions/projects.ts`.
Filter `'creates, edits, and archives a project'`.

1. Open `/projects`. Click **Create your first project** or **New project**, enter a unique E2E
   name and description, then **Create project**. Expect the name as a heading.
2. Open **More actions for** that name, choose **Edit project**, change the description and
   click **Save changes**. Verify the new description.
3. Choose **Archive project** from the same menu. Reload and open **Archived** or
   **View archived projects**. Verify the name at `/projects?filter=archived`.

## Reviews (reports)

The wizard turns notes into a review draft. See `app/reports/report-wizard.tsx`,
`app/actions/reports.ts` and `e2e/assistant-handoff.spec.ts`. Filter `'hands off review focus'`.
The test seeds a recent note and stubs external assistant pages locally.

1. With a note from the last week, open `/reports`. Keep **Last 7 days** and **All projects**.
2. Click **Continue**, enter an E2E focus under **What should the draft mention? (optional)**,
   click **Continue** again and choose **Formal**.
3. Click **Make review draft**. Expect the **Review draft** heading and an enabled **Save draft**.
