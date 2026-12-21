import { lazy, Suspense, useEffect, useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, Navigate, Outlet, RouterProvider, useLocation, useNavigate } from 'react-router-dom';
import { YF_API } from '@/dc/api';
// Inter ships with the app (latin subsets only): no call to an outside font server before the first screen
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/latin-700.css';
import './loading.css';
import { PAGES } from '@/app/routes';
import { resolveHref } from '@/dc/runtime';
import { installEnterNav } from '@/dc/enterNav';
import { installColResize } from '@/dc/colResize';
import { LoadingBar } from '@/components/LoadingBar';

const PrintPage = lazy(() => import('@/print/PrintPage'));
const ReportPage = lazy(() => import('@/print/ReportPage'));
const OutstandingPrint = lazy(() => import('@/print/OutstandingPrint'));
const GridPrint = lazy(() => import('@/print/GridPrint'));
const LedgerPrint = lazy(() => import('@/print/LedgerPrint'));
const RegisterPrint = lazy(() => import('@/print/RegisterPrint'));
const SlipPrint = lazy(() => import('@/print/BankPrints').then((m) => ({ default: m.SlipPrint })));
const ChequePrint = lazy(() => import('@/print/BankPrints').then((m) => ({ default: m.ChequePrint })));

/** Each screen is a full page (sidebar + content + assistant), exactly as in the design. */
function Root() {
  const { pathname } = useLocation();
  const nav = useNavigate();
  const session = useSyncExternalStore(YF_API.subscribe, () => YF_API.session);
  useEffect(() => YF_API.setNavigator((to) => nav(to)), [nav]);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  // Screen logic sometimes navigates by clicking a hidden <a href="X.dc.html">;
  // route those clicks through the router as well.
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.('a');
      const to = a && resolveHref(a.getAttribute('href') ?? undefined);
      if (!to || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      nav(to);
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, [nav]);
  // signed-out users only see the sign-in screen
  if (!session && pathname !== '/login') return <Navigate to="/login" replace />;
  if (session?.choosing && pathname !== '/login') return <Navigate to="/login" replace />;
  if (session && !session.choosing && pathname === '/login') return <Navigate to="/" replace />;
  return (
    <>
      <LoadingBar />
      <Suspense fallback={<ScreenSpinner />}>
        <Outlet />
      </Suspense>
    </>
  );
}

/** while a screen's code is being opened */
function ScreenSpinner() {
  return (
    <div className="yf-screen-spin" role="status" aria-live="polite">
      <LoadingBar force />
      <span className="yf-spin" />
      <span>Opening…</span>
    </div>
  );
}

const router = createBrowserRouter([
  {
    element: <Root />,
    children: [
      ...PAGES.map(({ path, Component }) => ({ path, element: <Component /> })),
      { path: '/print/outstanding', element: <OutstandingPrint /> },
      { path: '/print/ledgers', element: <LedgerPrint /> },
      { path: '/print/registers', element: <RegisterPrint /> },
      { path: '/print/bank-slip', element: <SlipPrint /> },
      { path: '/print/cheques', element: <ChequePrint /> },
      { path: '/print/grid/:kind', element: <GridPrint /> },
      { path: '/print/report/:regId', element: <ReportPage /> },
      { path: '/print/:slug/:id', element: <PrintPage /> },
      { path: '*', element: <Navigate to="/" replace /> }
    ]
  }
]);

// match the page background to the saved / system theme before first paint
try {
  const t = localStorage.getItem('yf-theme') ?? (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
  document.body.style.background = t === 'light' ? '#F4F3F0' : '#141414';
} catch {
  /* ignore */
}

installEnterNav(); // Enter → next field on every entry screen
installColResize(); // table columns: minimum width, drag to resize, remembered
createRoot(document.getElementById('root')!).render(<RouterProvider router={router} />);
