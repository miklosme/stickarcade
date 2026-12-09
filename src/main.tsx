import { createRoot } from 'react-dom/client';
import App from './App';
import { initAnalytics } from './analytics';
import './style.css';

createRoot(document.getElementById('root')!).render(<App />);
initAnalytics();
