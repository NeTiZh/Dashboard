import { useRef, useEffect } from 'react';
import { useBlocker, useLocation, Outlet } from 'react-router-dom';
import NProgress from 'nprogress';
import { PageReadyProvider } from '../contexts/PageReadyContext';
import ProtectedRoute from './ProtectedRoute';
import Footer from './Footer';
import Dashboard from '../pages/Dashboard';
import Profile from '../pages/Profile';
import Palworld from '../pages/Palworld';
import ProjectZomboid from '../pages/ProjectZomboid';
import VPS from '../pages/VPS';
import Tickets from '../pages/Tickets';
import Admin from '../pages/Admin';

NProgress.configure({ showSpinner: false, minimum: 0.08, trickleSpeed: 200 });

/** Composants par path pour le préchargement (avec ProtectedRoute pour les routes protégées) */
const ROUTE_ELEMENTS: Record<string, React.ReactNode> = {
  '/': <ProtectedRoute><Dashboard /></ProtectedRoute>,
  '/profile': <ProtectedRoute><Profile /></ProtectedRoute>,
  '/palworld': <ProtectedRoute><Palworld /></ProtectedRoute>,
  '/project-zomboid': <ProtectedRoute><ProjectZomboid /></ProtectedRoute>,
  '/vps': <ProtectedRoute><VPS /></ProtectedRoute>,
  '/tickets': <ProtectedRoute><Tickets /></ProtectedRoute>,
  '/admin': <ProtectedRoute><Admin /></ProtectedRoute>,
};

/** Paths qui n'ont pas besoin d'attendre (login, etc.) */
const SKIP_BLOCK_PATHS = ['/login'];

export default function RouteTransition() {
  const location = useLocation();
  const prevPathRef = useRef(location.pathname);
  const proceedRef = useRef(false);

  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      !SKIP_BLOCK_PATHS.includes(nextLocation.pathname) &&
      currentLocation.pathname !== nextLocation.pathname
  );

  useEffect(() => {
    if (blocker.state === 'blocked') {
      NProgress.start();
    }
    return () => { NProgress.done(); };
  }, [blocker.state]);

  useEffect(() => {
    prevPathRef.current = location.pathname;
  }, [location.pathname]);

  // Scroll en haut à chaque changement de route (désactive la restauration auto du navigateur)
  useEffect(() => {
    if ('scrollRestoration' in window.history) {
      window.history.scrollRestoration = 'manual';
    }
    const scrollToTop = () => {
      window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
    };
    scrollToTop();
    const t = setTimeout(scrollToTop, 100); // Fallback après le rendu
    return () => clearTimeout(t);
  }, [location.pathname]);

  const handleReadyRef = useRef<() => void>(() => {});

  useEffect(() => {
    if (blocker.state === 'blocked' && blocker.location) {
      const targetPath = blocker.location.pathname;
      const TargetElement = ROUTE_ELEMENTS[targetPath];
      if (!TargetElement) {
        handleReadyRef.current();
        return;
      }
      const t = setTimeout(() => handleReadyRef.current(), 5000);
      return () => clearTimeout(t);
    }
  }, [blocker.state, blocker.location?.pathname]);

  if (blocker.state === 'blocked' && blocker.location) {
    const targetPath = blocker.location.pathname;
    const TargetElement = ROUTE_ELEMENTS[targetPath];
    proceedRef.current = false;

    const handleReady = () => {
      if (proceedRef.current) return;
      proceedRef.current = true;
      NProgress.done();
      blocker.proceed();
    };
    handleReadyRef.current = handleReady;

    return (
      <>
        <div className="min-h-screen flex flex-col">
          <Outlet />
          <Footer />
        </div>
        {TargetElement && (
          <div
            aria-hidden="true"
            style={{
              position: 'fixed',
              left: '-9999px',
              top: 0,
              width: 1,
              height: 1,
              overflow: 'hidden',
              pointerEvents: 'none',
              opacity: 0,
            }}
          >
            <PageReadyProvider onReady={handleReady}>
              {TargetElement}
            </PageReadyProvider>
          </div>
        )}
      </>
    );
  }

  if (blocker.state === 'proceeding' || blocker.state === 'unblocked') {
    return (
      <div className="min-h-screen flex flex-col">
        <Outlet />
        <Footer />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col">
      <Outlet />
      <Footer />
    </div>
  );
}
