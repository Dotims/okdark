import { browser } from 'wxt/browser';

export function App() {
  const { name, version } = browser.runtime.getManifest();
  return (
    <main>
      <h1>{name}</h1>
      <p id="version">{version}</p>
    </main>
  );
}
