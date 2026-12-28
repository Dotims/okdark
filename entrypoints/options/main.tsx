import { createRoot } from 'react-dom/client';
import * as api from '../../src/ui/api.ts';
import { createStore } from '../../src/ui/store.ts';
import '../../src/ui/tokens.css';
import '../../src/ui/controls.css';
import { App } from './App.tsx';
import './options.css';

const store = createStore(api, await api.readSettings());

createRoot(document.getElementById('root')!).render(<App store={store} />);
