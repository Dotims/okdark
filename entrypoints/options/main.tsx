import { createRoot } from 'react-dom/client';
import '../../src/ui/words/tokens.css';
import * as api from '../../src/ui/api.ts';
import { createStore } from '../../src/ui/store.ts';
import { Options } from '../../src/ui/words/options/Options.tsx';

const store = createStore(api, await api.readSettings());

createRoot(document.getElementById('root')!).render(<Options store={store} />);
