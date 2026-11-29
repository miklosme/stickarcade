import { createRoot } from 'react-dom/client';
import App from './app';
import { Shot } from './shot';
import './models.css';

// ?shot=<id> is the bare page scripts/model-shot.ts photographs.
const shot = new URLSearchParams(window.location.search).get('shot');
createRoot(document.getElementById('root')!).render(shot ? <Shot id={shot} /> : <App />);
