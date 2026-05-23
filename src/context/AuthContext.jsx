/**
 * AuthContext.jsx
 *
 * Manages authentication state using AWS Amplify + Cognito.
 * Tokens are stored and refreshed automatically by Amplify.
 * All API calls go through src/services/api.js (authService).
 */
import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { authService } from '../services/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser]       = useState(null);   // { email, firstName, lastName }
  const [loading, setLoading] = useState(true);   // true while checking existing session

  // ── Restore session via Amplify on page load ────────────────────────────────
  // Amplify stores tokens in localStorage automatically.
  // We just ask "is anyone signed in?" and fetch their profile.
  useEffect(() => {
    authService.getSession().then(result => {
      if (result.success && result.user) setUser(result.user);
      setLoading(false);
    });
  }, []);

  // ── Sign In ─────────────────────────────────────────────────────────────────
  const signIn = useCallback(async (email, password) => {
    const result = await authService.signIn(email, password);
    if (result.success) setUser(result.user);
    return result;
  }, []);

  // ── Sign Up ─────────────────────────────────────────────────────────────────
  const signUp = useCallback(async ({ email, password, firstName, lastName }) => {
    return authService.signUp({ email, password, firstName, lastName });
  }, []);

  // ── Sign Out ────────────────────────────────────────────────────────────────
  const signOut = useCallback(async () => {
    await authService.signOut();
    setUser(null);
  }, []);

  const confirmSignUp = useCallback(async (email, code) => {
    return authService.confirmSignUp(email, code);
  }, []);

  const resendVerification = useCallback(async (email) => {
    return authService.resendVerification(email);
  }, []);

  return (
    <AuthContext.Provider value={{
      user,
      loading,
      isAuthenticated: !!user,
      signIn,
      signUp,
      confirmSignUp,
      signOut,
      resendVerification,
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within an AuthProvider');
  return ctx;
}
