import { createAuthClient } from 'better-auth/react';
import { twoFactorClient } from 'better-auth/client/plugins';

// Use same-origin Vite proxy in development (port 5173 -> :5000) when VITE_API_BASE_URL is unset,
// or the authoritative InstaBox backend origin in production.
const getAuthBaseUrl = () => {
  const envUrl =
    import.meta.env.VITE_API_BASE_URL ||
    import.meta.env.VITE_API_URL;
  if (envUrl) {
    const stripped = envUrl.replace(/\/api\/?$/, '').replace(/\/+$/, '').trim();
    if (stripped) {
      return stripped;
    }
  }
  if (typeof window !== 'undefined') {
    return window.location.origin;
  }
  return 'http://localhost:5000';
};

export const authClient = createAuthClient({
  baseURL: getAuthBaseUrl(),
  plugins: [twoFactorClient()],
  fetchOptions: {
    credentials: 'include'
  }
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
