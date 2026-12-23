import { PrismaClient } from '@prisma/client';
import { expect, test as base } from '@playwright/test';
import { mainNavigation, signInAsDemoUser } from './support/auth';

const test = base.extend<{ review: { note: string; countDrafts: () => Promise<number> } }>({
  review: async ({ page }, runFixture) => {
    const url = process.env.DATABASE_URL ?? '';
    const database = URL.canParse(url) ? new URL(url) : null;
    if (
      !database ||
      !['postgres:', 'postgresql:'].includes(database.protocol) ||
      !['localhost', '127.0.0.1', '[::1]'].includes(database.hostname) ||
      database.searchParams.has('host')
    ) {
      throw new Error('Review E2E needs DATABASE_URL for a local PostgreSQL test database.');
    }
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await signInAsDemoUser(page);
    const db = new PrismaClient({ datasourceUrl: url });
    try {
      const { id: userId } = await db.user.findUniqueOrThrow({
        where: { email: 'dev-user@jobmark.local' },
        select: { id: true },
      });
      const note = `E2E review note ${Date.now()}`;
      const { id } = await db.activity.create({
        data: { userId, content: note, logDate: new Date(Date.now() - 86_400_000) },
      });
      try {
        await runFixture({ note, countDrafts: () => db.report.count({ where: { userId } }) });
      } finally {
        await db.activity.deleteMany({ where: { id, userId } });
      }
    } finally {
      await db.$disconnect();
    }
  },
});

test('keeps failed review generation out of drafts and saves an All projects review', async ({
  page,
  review,
}) => {
  const { note, countDrafts } = review;
  const project = `E2E empty ${Date.now()}`;
  await page.goto('/projects');
  await page
    .getByRole('button', { name: /New project|Create your first project/ })
    .first()
    .click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('#name').fill(project);
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  await expect(page.getByRole('heading', { name: project })).toBeVisible();

  await mainNavigation(page).getByRole('link', { name: 'Reviews', exact: true }).click();
  const history = page.getByRole('tab', { name: 'Review drafts' });
  const drafts = page.getByRole('button', { name: /^Expand / });
  await history.click();
  const initialCount = await drafts.count();

  await page.getByRole('tab', { name: 'New review' }).click();
  await page.getByRole('button', { name: 'Last 7 days' }).click();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  const generate = async () => {
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await page.getByRole('button', { name: /^Formal/ }).click();
    await page.getByRole('button', { name: 'Make review draft' }).press('Enter');
  };
  const projects = page.getByRole('combobox', { name: 'Projects' });
  const save = page.getByRole('button', { name: 'Save draft', exact: true });
  await projects.click();
  await page.getByRole('option', { name: project }).click();
  await generate();
  const panel = page.getByRole('tabpanel');
  await expect(panel.getByRole('alert')).toHaveText(
    'No notes match this selection. Go back to change the project or dates.'
  );
  await expect(panel.locator('textarea')).toHaveCount(0);
  await expect(save).toHaveCount(0);
  expect(await countDrafts()).toBe(initialCount);

  const back = page.getByRole('button', { name: 'Back', exact: true });
  await back.press('Enter');
  await expect(projects).toHaveText(project);
  // An overlong focus must survive Back without invalidating the next date check.
  const focus = page.getByLabel('What should the draft mention? (optional)');
  await focus.fill('x'.repeat(4001));
  await back.press('Enter');
  // The initial ready status can stay visible during the debounce.
  const validation = page.waitForResponse(response => {
    const request = response.request();
    return Boolean(request.headers()['next-action'] && request.postData()?.includes('"30d"'));
  });
  await page.getByRole('button', { name: 'Last 30 days' }).click();
  expect((await validation).ok()).toBe(true);
  await expect(panel.getByText('Ready to make the draft')).toBeVisible();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(projects).toHaveText(project);
  await projects.click();
  await page.getByRole('option', { name: 'All projects' }).click();
  await expect(projects).toHaveText('All projects');
  await expect(focus).toHaveValue('x'.repeat(4001));
  await generate();
  await expect(panel.getByRole('alert')).toContainText('Could not create the draft. Try again');
  await expect(panel.locator('textarea')).toHaveCount(0);
  await expect(save).toHaveCount(0);
  expect(await countDrafts()).toBe(initialCount);
  await back.click();
  await focus.clear();

  await generate();
  await expect(panel.locator('textarea')).toHaveValue(new RegExp(note));
  await save.click();
  await expect(page.getByRole('button', { name: 'Draft saved' })).toBeVisible();

  const expectSavedDraft = async () => {
    await history.click();
    await expect(drafts).toHaveCount(initialCount + 1);
    await drafts.first().click();
    await expect(panel.getByText(note)).toBeVisible();
  };

  await expectSavedDraft();
  await page.reload();
  await expectSavedDraft();
});
