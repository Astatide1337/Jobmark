import { expect, test } from '@playwright/test';
import { mainNavigation, signInAsDemoUser } from './support/auth';

test('keeps failed review generation out of drafts and saves an All projects review', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await signInAsDemoUser(page);
  const note = `E2E review note ${Date.now()}`;
  const project = `E2E empty ${Date.now()}`;
  await page.locator('textarea[name="content"]').fill(note);
  await page.getByRole('button', { name: 'Save note', exact: true }).click();
  await expect(page.getByText(note, { exact: true })).toBeVisible();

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
  const start = async () => {
    await page.getByRole('tab', { name: 'New review' }).click();
    await page.getByRole('button', { name: 'Last 7 days' }).click();
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
  };
  const generate = async () => {
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await page.getByRole('button', { name: /^Formal/ }).click();
    await page.getByRole('button', { name: 'Make review draft' }).press('Enter');
  };
  const projects = page.getByRole('combobox', { name: 'Projects' });
  const save = page.getByRole('button', { name: 'Save draft', exact: true });
  await start();
  await projects.click();
  await page.getByRole('option', { name: project }).click();
  await generate();
  const panel = page.getByRole('tabpanel');
  await expect(panel.getByRole('alert')).toHaveText(
    'No notes match this selection. Go back to change the project or dates.'
  );
  await expect(panel.locator('textarea')).toHaveCount(0);
  await expect(save).toHaveCount(0);
  await page.getByRole('button', { name: 'Back', exact: true }).press('Enter');
  await expect(projects).toHaveText(project);
  await history.click();
  await expect(drafts).toHaveCount(initialCount);
  await page.reload();
  await history.click();
  await expect(drafts).toHaveCount(initialCount);

  await start();
  await expect(projects).toHaveText('All projects');
  const focus = page.getByLabel('What should the draft mention? (optional)');
  // Exceed the server's 4,000-character limit to exercise a thrown generation failure.
  await focus.fill('x'.repeat(4001));
  await generate();
  await expect(panel.getByRole('alert')).toContainText('Could not create the draft. Try again');
  await expect(panel.locator('textarea')).toHaveCount(0);
  await expect(save).toHaveCount(0);
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await focus.clear();

  await generate();
  await expect(panel.locator('textarea')).toHaveValue(new RegExp(note));
  await save.click();
  await expect(page.getByRole('button', { name: 'Draft saved' })).toBeVisible();
  await page.reload();
  await history.click();
  await expect(drafts).toHaveCount(initialCount + 1);
  await drafts.first().click();
  await expect(panel.getByText(note)).toBeVisible();
});
