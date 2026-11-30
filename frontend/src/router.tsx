import { createBrowserRouter, type RouteObject } from 'react-router';
import { SiteLayout } from './layouts/SiteLayout';
import HomePage from './pages/HomePage';
import { NotFoundPage, RouteError } from './pages/NotFoundPage';

const lazy = (load: () => Promise<{ default: React.ComponentType }>) => async () => ({
  Component: (await load()).default,
});

const routes: RouteObject[] = [
  {
    element: <SiteLayout />,
    errorElement: <RouteError />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'events', lazy: lazy(() => import('./pages/DiscoverPage')) },
      { path: 'events/:slug', lazy: lazy(() => import('./pages/EventDetailPage')) },
      { path: 'events/:slug/seats', lazy: lazy(() => import('./pages/SeatSelectionPage')) },
      { path: 'checkout/:holdId', lazy: lazy(() => import('./pages/CheckoutPage')) },
      { path: 'bookings/:reference', lazy: lazy(() => import('./pages/BookingPage')) },
      { path: 'account', lazy: lazy(() => import('./pages/AccountPage')) },
      { path: 'login', lazy: async () => ({ Component: (await import('./pages/AuthPage')).LoginPage }) },
      {
        path: 'register',
        lazy: async () => ({ Component: (await import('./pages/AuthPage')).RegisterPage }),
      },
      { path: 'credits', lazy: lazy(() => import('./pages/CreditsPage')) },
      ...(import.meta.env.DEV
        ? [{ path: 'styleguide', lazy: lazy(() => import('./pages/StyleguidePage')) }]
        : []),
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];

export const router = createBrowserRouter(routes);
