import { createAuthClient } from 'better-auth/react';

// In development, defaults to backend API port (5000) or window.location.origin
const getAuthBaseUrl = () => {
  const envUrl = import.meta.env.VITE_API_URL || import.meta.env.VITE_API_BASE_URL;
  if (envUrl) {
    return envUrl.replace(/\/api\/?$/, '');
  }
  if (typeof window !== 'undefined') {
    if (window.location.port === '5173') {
      return `${window.location.protocol}//${window.location.hostname}:5000`;
    }
    return window.location.origin;
  }
  return 'http://localhost:5000';
};

export const authClient = createAuthClient({
  baseURL: getAuthBaseUrl()
});

export const signIn = authClient.signIn;
export const signUp = authClient.signUp;
export const signOut = authClient.signOut;
export const useSession = authClient.useSession;
export const getSession = authClient.getSession;

export interface AuthClientResult<T = any> {
  data?: T;
  error?: {
    message?: string;
    code?: string;
    status?: number;
  };
}

export const forgetPassword = async (params: {
  email: string;
  redirectTo?: string;
}): Promise<AuthClientResult> => {
  return (authClient as any).forgetPassword(params);
};

export const resetPassword = async (params: {
  newPassword: string;
  token: string;
}): Promise<AuthClientResult> => {
  return (authClient as any).resetPassword(params);
};

export const verifyEmail = async (params: {
  token: string;
  callbackURL?: string;
}): Promise<AuthClientResult> => {
  return (authClient as any).verifyEmail({
    query: {
      token: params.token,
      callbackURL: params.callbackURL
    }
  });
};

export const sendVerificationEmail = async (params: {
  email: string;
  callbackURL?: string;
}): Promise<AuthClientResult> => {
  return (authClient as any).sendVerificationEmail(params);
};
