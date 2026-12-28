// src/main.tsx
import { QueryClientProvider } from '@tanstack/react-query';
import React from 'react';
import ReactDOM from 'react-dom/client';
import { RouterProvider } from 'react-router-dom';
import { ThemeProvider } from '@/shared/contexts/ThemeContext';
import { AuthProvider } from '@/shared/hooks/useAuth';
import { initAnalytics } from '@/shared/lib/analytics';
import { recordFirstVisitCampaign } from '@/shared/lib/joinFunnelAnalytics';
import { queryClient } from '@/shared/lib/queryClient';
import { registerChunkReloadHandler } from '@/shared/utils/registerChunkReloadHandler';
import { router } from './router';
import { initSentry } from './sentry';

// Initialize Sentry first
initSentry();

void initAnalytics();
recordFirstVisitCampaign(window.location.search);

// Recover from stale-chunk load failures after a deploy (Vite vite:preloadError).
registerChunkReloadHandler();

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <RouterProvider router={router} />
        </AuthProvider>
      </QueryClientProvider>
    </ThemeProvider>
  </React.StrictMode>,
);
