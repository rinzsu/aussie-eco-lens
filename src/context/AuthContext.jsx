import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { authService } from '../services/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser]       = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    authService.getSession().then(result => {
      if (result.success && result.user) setUser(result.user);
      setLoading(false);
    });
  }, []);

  const signIn = useCallback(async (email, password) => {
    const result = await authService.signIn(email, password);
    if (result.success) setUser(result.user);
    return result;
  }, []);

  const signUp = useCallback(async ({ email, firstName, lastName }) => {
    return authService.signUp({ email, firstName, lastName });
  }, []);

  const completeNewPassword = useCallback(async (newPassword) => {
    const result = await authService.completeNewPassword(newPassword);
    if (result.success) setUser(result.user);
    return result;
  }, []);

  const signOut = useCallback(async () => {
    await authService.signOut();
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider value={{
      user,
      loading,
      isAuthenticated: !!user,
      signIn,
      signUp,
      completeNewPassword,
      signOut,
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
