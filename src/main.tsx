import React from 'react';
import ReactDOM from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from 'react-router-dom';
import App from '@/App';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { AuthProvider } from '@/contexts/AuthContext';
import { DateRangeProvider } from '@/contexts/DateRangeContext';
import { ToastProvider } from '@/contexts/ToastContext';
import '@/index.css';

const qc = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: false } } });

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <QueryClientProvider client={qc}>
      <ThemeProvider><ToastProvider><AuthProvider><DateRangeProvider>
        <BrowserRouter><App /></BrowserRouter>
      </DateRangeProvider></AuthProvider></ToastProvider></ThemeProvider>
    </QueryClientProvider>
  </React.StrictMode>,
);
