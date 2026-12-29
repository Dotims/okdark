import { createRoot } from 'react-dom/client';
import '../../src/ui/dimmer/tokens.css';
import * as api from '../../src/ui/api.ts';
import { Options } from '../../src/ui/dimmer/options/Options.tsx';
import { createStore } from '../../src/ui/store.ts';

const store = createStore(api, await api.readSettings());

createRoot(document.getElementById('root')!).render(<Options store={store} />);
