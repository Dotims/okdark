import { createRoot } from 'react-dom/client';
import '../../src/ui/words/tokens.css';
import * as api from '../../src/ui/api.ts';
import { createStore } from '../../src/ui/store.ts';
import { Popup } from '../../src/ui/words/popup/Popup.tsx';

/** Long enough for an answer, too short to notice: most popups open in their final state. */
const PATIENCE = 120;

const late = <T,>(value: T) =>
  new Promise<T>((resolve) => setTimeout(() => resolve(value), PATIENCE));

const [settings, tab] = await Promise.all([
  api.readSettings(),
  api.targetTab(),
  document.fonts.load("90px 'Archivo'"),
]);
const [status, ground] = tab
  ? await Promise.all([
      Promise.race([api.readStatus(tab.id), late(undefined)]),
      Promise.race([api.readGround(tab.id), late(null)]),
    ])
  : [null, null];

createRoot(document.getElementById('root')!).render(
  <Popup store={createStore(api, settings)} tab={tab} status={status} ground={ground} />,
);
