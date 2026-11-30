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
      { path: 'events/:slug/seats', lazy: lazy(() => import('./pages/SeatSelectionPage')) },
      ...(import.meta.env.DEV
        ? [{ path: 'styleguide', lazy: lazy(() => import('./pages/StyleguidePage')) }]
        : []),
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];

export const router = createBrowserRouter(routes);
