import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

const root = document.getElementById('root');
if (!root) throw new Error('Verity root element is missing');

createRoot(root).render(
  <StrictMode>
    <main>
      <h1>Verity</h1>
      <p>Compare regression evidence across two code revisions.</p>
    </main>
  </StrictMode>,
);
