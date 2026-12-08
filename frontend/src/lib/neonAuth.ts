import { createAuthClient } from "@neon/auth";
import { BetterAuthReactAdapter } from "@neon/auth/react/adapters";
import { APP_CONFIG } from "../app/config";

export const neonAuthClient = APP_CONFIG.neonAuthUrl
  ? createAuthClient(APP_CONFIG.neonAuthUrl, {
      adapter: BetterAuthReactAdapter(),
    })
  : null;

export function isNeonAuthEnabled(): boolean {
  return neonAuthClient !== null;
}

function getClientOrThrow() {
  if (!neonAuthClient) {
    throw new Error("Neon Auth is not configured (VITE_NEON_AUTH_URL is unset).");
  }
  return neonAuthClient;
}

export async function getNeonAuthJwt(): Promise<string> {
  const client = getClientOrThrow();
  const res = await client.token();
  if (res.error || !res.data?.token) {
    throw new Error(res.error?.message || "Failed to obtain Neon Auth JWT token.");
  }
  return res.data.token;
}

export async function signInWithNeonAuth(email: string, password: string): Promise<string> {
  const client = getClientOrThrow();
  const res = await client.signIn.email({ email, password });
  if (res.error) {
    throw new Error(res.error.message || "Neon Auth sign-in failed.");
  }
  return getNeonAuthJwt();
}

export async function signUpWithNeonAuth(payload: {
  email: string;
  password: string;
  name: string;
}): Promise<string> {
  const client = getClientOrThrow();
  const res = await client.signUp.email({
    email: payload.email,
    password: payload.password,
    name: payload.name,
  });
  if (res.error) {
    throw new Error(res.error.message || "Neon Auth sign-up failed.");
  }
  return getNeonAuthJwt();
}

export async function signOutNeonAuth(): Promise<void> {
  if (!neonAuthClient) {
    return;
  }
  try {
    await neonAuthClient.signOut();
  } catch {
    // Ignore errors when no Neon Auth session cookie is active.
  }
}
