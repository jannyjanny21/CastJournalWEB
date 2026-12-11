import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { jwtDecode } from 'jwt-decode';
import {
  api,
  setTokenGetter,
  setRefreshTokenGetter,
  setTokenRefreshedHandler,
  setUnauthorizedHandler,
} from '../api/client';
import type { AuthResponse, CurrentUser, DecodedToken, RegisterResult, VerifyEmailResult } from '../types/auth';
import { AuthContext } from './auth-context';
import { clearSavedResponses, pruneSavedResponses, setReadCacheUser } from '../offline/readCache';
import { drafts } from '../offline/drafts';

const TOKEN_KEY = 'castjournal_token';
const REFRESH_TOKEN_KEY = 'castjournal_refresh_token';
const ROLE_CLAIM = 'http://schemas.microsoft.com/ws/2008/06/identity/claims/role';

/**
 * The signed-in angler from the access token. An expired token still counts when a refresh token is
 * kept: the next request refreshes it, and offline (F-13) the angler stays signed in and can keep
 * reading saved trips instead of being sent to the login page.
 */
function decodeUser(token: string, allowExpired = !!localStorage.getItem(REFRESH_TOKEN_KEY)): CurrentUser | null {
  try {
    const decoded = jwtDecode<DecodedToken>(token);
    if (decoded.exp * 1000 < Date.now() && !allowExpired) return null;

    const rawRole = decoded[ROLE_CLAIM] ?? decoded.role;
    const roles = !rawRole ? [] : Array.isArray(rawRole) ? rawRole : [rawRole];

    return {
      id: decoded.sub,
      email: decoded.email,
      fullName: decoded.name ?? null,
      roles,
    };
  } catch {
    return null;
  }
}

function readStoredToken(): string | null {
  const stored = localStorage.getItem(TOKEN_KEY);
  if (!stored) return null;
  // Note: this only checks the access token's own exp claim. If it's
  // expired but a refresh token exists, the first API call will
  // silently refresh it — this just governs the initial render.
  if (!decodeUser(stored)) {
    return stored; // let the first request attempt a silent refresh rather than bouncing to login immediately
  }
  return stored;
}

// Drop offline copies older than 30 days once per page load.
void pruneSavedResponses();

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(readStoredToken);
  const [sessionExpiredMessage, setSessionExpiredMessage] = useState<string | null>(null);

  const user = useMemo(() => (token ? decodeUser(token) : null), [token]);
  setReadCacheUser(user?.id ?? null);

  const clearSession = (expired = false) => {
    // Saved offline copies belong to this angler; don't leave them for the next person on this device.
    void clearSavedResponses();
    void drafts.clearAll();
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(REFRESH_TOKEN_KEY);
    setToken(null);
    if (expired) {
      setSessionExpiredMessage('Your session has expired. Please log in again.');
    }
  };

  setTokenGetter(() => localStorage.getItem(TOKEN_KEY));
  setRefreshTokenGetter(() => localStorage.getItem(REFRESH_TOKEN_KEY));
  setUnauthorizedHandler(() => clearSession(true));
  setTokenRefreshedHandler((newToken, newRefreshToken) => {
    localStorage.setItem(TOKEN_KEY, newToken);
    localStorage.setItem(REFRESH_TOKEN_KEY, newRefreshToken);
    setToken(newToken);
  });

  const applyAuthResponse = (res: AuthResponse) => {
    localStorage.setItem(TOKEN_KEY, res.token);
    localStorage.setItem(REFRESH_TOKEN_KEY, res.refreshToken);
    setToken(res.token);
    setSessionExpiredMessage(null);
  };

  const login = async (email: string, password: string) => {
    const res = await api.post<AuthResponse>('/auth/login', { email, password });
    applyAuthResponse(res);
  };
  const googleLogin = async (credential: string, acceptPrivacyPolicy = false) => {
    const res = await api.post<AuthResponse>('/auth/google', { credential, acceptPrivacyPolicy });
    applyAuthResponse(res);
  };

  const register = async (payload: {
    userName: string;
    email: string;
    fullName: string;
    password: string;
    acceptPrivacyPolicy: boolean;
  }) => {
    // No session yet: the angler has to open the link sent to their inbox first.
    return api.post<RegisterResult>('/auth/register', payload);
  };

  const verifyEmail = async (email: string, token: string) => {
    const res = await api.post<VerifyEmailResult>('/auth/verify-email', { email, token });
    if (res.session) applyAuthResponse(res.session);
    return res;
  };

  const resendVerification = async (email: string) => {
    await api.post('/auth/resend-verification', { email });
  };

 const logout = async () => {
  const refreshToken = localStorage.getItem(REFRESH_TOKEN_KEY);
  try {
    await api.post('/auth/logout', { refreshToken: refreshToken ?? '' });
  } catch {
    // Best effort — clear the local session regardless of whether the
    // server call succeeded (e.g. token already expired).
  }
  // Tell Google's library to forget the cached account choice, so the
  // next sign-in shows the picker instead of silently continuing as
  // whoever was last signed in.
  window.google?.accounts.id.disableAutoSelect();
  clearSession(false);
};

  const forgotPassword = async (email: string) => {
  await api.post('/auth/forgot-password', { email });
  };

  const resetPassword = async (email: string, token: string, newPassword: string) => {
  await api.post('/auth/reset-password', { email, token, newPassword });
  };


  return (  
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: !!user,
        login,
        register,
        verifyEmail,
        resendVerification,
        googleLogin,
        logout,
        sessionExpiredMessage,
        clearSessionExpiredMessage: () => setSessionExpiredMessage(null),
        forgotPassword,
        resetPassword,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
