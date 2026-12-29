import { createRoot } from 'react-dom/client';
import '../../src/ui/dimmer/tokens.css';
import * as api from '../../src/ui/api.ts';
import { Popup } from '../../src/ui/dimmer/popup/Popup.tsx';
import { createStore } from '../../src/ui/store.ts';

/** Long enough for an answer, too short to notice: most popups open in their final state. */
const PATIENCE = 120;

const [settings, tab] = await Promise.all([
  api.readSettings(),
  api.targetTab(),
  // the display measures its words, so their letters have to be there
  document.fonts.load("15px 'Okdark Engraved'"),
]);
const status = tab
  ? await Promise.race([
      api.readStatus(tab.id),
      new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), PATIENCE)),
    ])
  : null;

createRoot(document.getElementById('root')!).render(
  <Popup store={createStore(api, settings)} tab={tab} status={status} />,
);
