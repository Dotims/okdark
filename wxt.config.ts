import { defineConfig } from 'wxt';

const probe = process.env.OKDARK_PROBE === '1';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  imports: false,
  webExt: { disabled: true },
  outDir: probe ? '.output/test' : '.output',
  manifest: {
    name: 'okdark',
    description: 'Dark mode for every website. Small, fast, and it never touches the page.',
    permissions: ['storage', 'unlimitedStorage', 'scripting'],
    host_permissions: ['<all_urls>'],
    minimum_chrome_version: '140',
  },
  vite: () => ({ define: { __PROBE__: JSON.stringify(probe) } }),
});
