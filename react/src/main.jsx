import React from 'react';
import { createRoot } from 'react-dom/client';
import { Toaster } from 'sonner';
import App from './App.jsx';
import { TooltipProvider } from './components/ui/parts.jsx';
import './index.css';

createRoot(document.getElementById('root')).render(
  <TooltipProvider delayDuration={250}>
    <App />
    <Toaster position="bottom-center" toastOptions={{ style: { background: '#0b0b0b', color: '#fff', border: '1px solid #b08d57', borderRadius: 8, fontSize: 14 } }} />
  </TooltipProvider>,
);
