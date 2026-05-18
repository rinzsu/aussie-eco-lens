/**
 * ProtectedRoute.jsx
 *
 * Wraps any route that requires authentication.
 * If the user is not signed in, redirects to /signup (as per assignment spec).
 * Shows a loading screen while the initial session check is running.
 */
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function ProtectedRoute({ children }) {
  const { isAuthenticated, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: '#fbf9f5',
          flexDirection: 'column',
          gap: 16,
        }}
      >
        <span
          className="material-symbols-outlined loading-spinner"
          style={{ fontSize: 40, color: '#26170c' }}
        >
          progress_activity
        </span>
        <p style={{ fontSize: 14, color: '#4f453f', fontWeight: 500 }}>Loading AussieEcoLens…</p>
      </div>
    );
  }

  if (!isAuthenticated) {
    // Redirect unauthenticated users to sign-up (assignment spec requirement)
    // The sign-up page has a "Already have an account? Login" link for existing users
    return <Navigate to="/signup" state={{ from: location }} replace />;
  }

  return children;
}
