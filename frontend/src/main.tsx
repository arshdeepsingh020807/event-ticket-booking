import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router/dom';
import { router } from './router';
import { ToastProvider } from './components/ui/overlays';
import { ApiError } from './services/api';
import { applyTheme } from './utils/theme';
import './styles/index.css';

applyTheme();

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Client errors (404, 401, 422) will not change on retry; only network and server errors are retried.
      retry: (count, err) => !(err instanceof ApiError && err.status >= 400 && err.status < 500) && count < 2,
      refetchOnWindowFocus: false,
    },
  },
});

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </QueryClientProvider>
  </StrictMode>,
);
