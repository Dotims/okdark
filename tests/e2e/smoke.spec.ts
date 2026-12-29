import { expect, test } from '@playwright/test';
import { launchWithExtension } from '../../harness/extension.mjs';
import { startServers } from '../../harness/server.mjs';
import pkg from '../../package.json' with { type: 'json' };

// Also run by `pnpm release`, with the package as somebody gets it: nothing here may need a test build.

const PAGE = `<!doctype html><title>t</title>
<style>body { background: #fff; color: #222 } button { background: #eee }</style>
<p>A light page</p><button>A button</button>`;

test('the built extension starts, turns a light page dark and shows its version', async () => {
  const servers = await startServers({ ports: [0], pages: new Map([['/light.html', PAGE]]) });
  const ext = await launchWithExtension();
  try {
    const page = await ext.context.newPage();
    const colors = () =>
      page.evaluate(() => {
        const [body, button] = ['body', 'button'].map((name) =>
          getComputedStyle(document.querySelector(name)!),
        );
        return [body!.backgroundColor, body!.color, button!.backgroundColor];
      });
    await page.emulateMedia({ colorScheme: 'light' });
    await expect
      .poll(async () => {
        await page.goto(`${servers.a}/light.html`);
        return (await colors())[0];
      })
      .toBe('rgb(18, 18, 18)');
    const [, text, button] = await colors();
    expect(parseInt(text!.slice(4))).toBeGreaterThan(180);
    expect(parseInt(button!.slice(4))).toBeLessThan(60);

    await page.goto(`chrome-extension://${ext.id}/options.html`);
    await expect(page.locator('#version')).toHaveText(`Version ${pkg.version}`);
  } finally {
    await ext.close();
    await servers.close();
  }
});
