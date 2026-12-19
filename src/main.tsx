import { createRoot } from 'react-dom/client';
import '@fontsource/orbitron/500.css';
import '@fontsource/orbitron/700.css';
import '@fontsource/rajdhani/500.css';
import '@fontsource/rajdhani/600.css';
import '@fontsource/rajdhani/700.css';
import '@fontsource/exo-2/400.css';
import '@fontsource/exo-2/600.css';
import './styles.css';
import App from './App';

createRoot(document.getElementById('root')!).render(<App />);

// Exposed for automated visual tests and modding/debugging from the console.
import { useStore } from './game/store';
(window as unknown as { __galactic: typeof useStore }).__galactic = useStore;
