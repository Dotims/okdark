import { createRoot } from 'react-dom/client';
import * as api from '../../src/ui/api.ts';
import { createStore } from '../../src/ui/store.ts';
import '../../src/ui/tokens.css';
import '../../src/ui/controls.css';
import { App } from './App.tsx';
import './popup.css';

/** Long enough for an answer, too short to notice: most popups open in their final state. */
const PATIENCE = 120;

const [settings, tab] = await Promise.all([api.readSettings(), api.targetTab()]);
const status = tab
  ? await Promise.race([
      api.readStatus(tab.id),
      new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), PATIENCE)),
    ])
  : null;

createRoot(document.getElementById('root')!).render(
  <App store={createStore(api, settings)} tab={tab} status={status} />,
);
