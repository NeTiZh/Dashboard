import { createBrowserRouter, createRoutesFromElements, RouterProvider, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './contexts/AuthContext';
import { ThemeProvider } from './contexts/ThemeContext';
import { ToastProvider } from './contexts/ToastContext';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Palworld from './pages/Palworld';
import ProjectZomboid from './pages/ProjectZomboid';
import VPS from './pages/VPS';
import Profile from './pages/Profile';
import Tickets from './pages/Tickets';
import Admin from './pages/Admin';
import ProtectedRoute from './components/ProtectedRoute';
import RouteTransition from './components/RouteTransition';
import { useVisitTracker } from './hooks/useVisitTracker';
import 'nprogress/nprogress.css';

function AppLayout() {
  useVisitTracker();
  return <RouteTransition />;
}

const rootElement = (
  <ThemeProvider>
    <AuthProvider>
      <ToastProvider>
        <AppLayout />
      </ToastProvider>
    </AuthProvider>
  </ThemeProvider>
);

const router = createBrowserRouter(
  createRoutesFromElements(
    <Route element={rootElement}>
      <Route path="/login" element={<Login />} />
      <Route path="/" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
      <Route path="/palworld" element={<ProtectedRoute><Palworld /></ProtectedRoute>} />
      <Route path="/project-zomboid" element={<ProtectedRoute><ProjectZomboid /></ProtectedRoute>} />
      <Route path="/vps" element={<ProtectedRoute><VPS /></ProtectedRoute>} />
      <Route path="/profile" element={<ProtectedRoute><Profile /></ProtectedRoute>} />
      <Route path="/tickets" element={<ProtectedRoute><Tickets /></ProtectedRoute>} />
      <Route path="/admin" element={<ProtectedRoute><Admin /></ProtectedRoute>} />
      <Route path="*" element={
        <div className="min-h-screen flex items-center justify-center bg-card-bg">
          <p className="text-text-muted">Chargement...</p>
          <Navigate to="/" replace />
        </div>
      } />
    </Route>
  )
);

function App() {
  return <RouterProvider router={router} />;
}

export default App;

