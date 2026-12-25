import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import '@fontsource-variable/dm-sans';
import './styles.css';
import './dashboard.css';
import './welcome.css';

const root = document.getElementById('root');
if (!root) throw new Error('Verity root element is missing');

createRoot(root).render(<StrictMode><App /></StrictMode>);
