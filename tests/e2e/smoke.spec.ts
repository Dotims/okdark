import { expect, test } from '@playwright/test';
import { launchWithExtension } from '../../harness/extension.mjs';
import pkg from '../../package.json' with { type: 'json' };

test('the built extension starts and the options page shows its version', async () => {
  const ext = await launchWithExtension();
  try {
    const page = await ext.context.newPage();
    await page.goto(`chrome-extension://${ext.id}/options.html`);
    await expect(page.locator('#version')).toHaveText(`Version ${pkg.version}`);
  } finally {
    await ext.close();
  }
});
