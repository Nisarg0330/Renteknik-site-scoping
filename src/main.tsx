import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import './styles/tokens.css';
import './styles/app.css';
import { App } from './app/App';
import { startSync } from './data/sync';

void startSync();

createRoot(document.getElementById('root')!).render(<App />);
