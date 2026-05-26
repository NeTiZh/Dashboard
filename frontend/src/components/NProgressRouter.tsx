import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import NProgress from 'nprogress';

NProgress.configure({
  showSpinner: false,
  minimum: 0.08,
  trickleSpeed: 200,
});

export default function NProgressRouter() {
  const location = useLocation();

  useEffect(() => {
    NProgress.start();
    const timer = setTimeout(() => NProgress.done(), 150);
    return () => clearTimeout(timer);
  }, [location.pathname]);

  return null;
}
