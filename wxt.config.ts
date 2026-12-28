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
    permissions: ['storage', 'unlimitedStorage', 'scripting', 'declarativeContent'],
    host_permissions: ['<all_urls>'],
    action: { default_icon: { 16: 'icon/16.png', 32: 'icon/32.png', 48: 'icon/48.png' } },
    commands: {
      'toggle-site': {
        suggested_key: { default: 'Alt+Shift+A' },
        description: 'Switch this site on or off',
      },
      'toggle-global': {
        suggested_key: { default: 'Alt+Shift+D' },
        description: 'Switch okdark on or off everywhere',
      },
    },
    minimum_chrome_version: '140',
  },
  vite: () => ({ define: { __PROBE__: JSON.stringify(probe) } }),
});
