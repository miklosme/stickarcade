import { createRoot } from 'react-dom/client';
import App from './app';
import '../models/models.css';
import './viewer.css';

createRoot(document.getElementById('root')!).render(<App />);
