import type {
  DoctorRegisterFormValues,
  ForgotPasswordFormValues,
  LoginFormValues,
  RegisterFormValues,
  ResetPasswordFormValues,
  VerifyEmailFormValues,
} from "../schemas/authSchema";
import type { AuthResponse, AuthUser, MessageResponse, UserRole } from "../types/api";
import { apiClient } from "./apiClient";

export async function registerPatient(payload: RegisterFormValues): Promise<AuthResponse> {
  const { confirm_password: _, ...body } = payload;
  const response = await apiClient.post<AuthResponse>("/api/v1/auth/register/patient", body);
  return response.data;
}

export async function registerDoctor(
  payload: RegisterFormValues | DoctorRegisterFormValues,
): Promise<AuthResponse> {
  const { confirm_password: _, ...body } = payload;
  const response = await apiClient.post<AuthResponse>("/api/v1/auth/register/doctor", body);
  return response.data;
}

export async function login(payload: LoginFormValues): Promise<AuthResponse> {
  const response = await apiClient.post<AuthResponse>("/api/v1/auth/login", payload);
  return response.data;
}

export async function refreshSession(): Promise<AuthResponse> {
  const response = await apiClient.post<AuthResponse>("/api/v1/auth/refresh");
  return response.data;
}

export async function logout(): Promise<void> {
  await apiClient.post("/api/v1/auth/logout");
}

export async function logoutAll(): Promise<void> {
  await apiClient.post("/api/v1/auth/logout-all");
}

export async function forgotPassword(payload: ForgotPasswordFormValues): Promise<MessageResponse> {
  const response = await apiClient.post<MessageResponse>(
    "/api/v1/auth/forgot-password",
    payload,
  );
  return response.data;
}

export async function resetPassword(payload: ResetPasswordFormValues): Promise<MessageResponse> {
  const response = await apiClient.post<MessageResponse>("/api/v1/auth/reset-password", payload);
  return response.data;
}

export async function verifyEmail(payload: VerifyEmailFormValues): Promise<MessageResponse> {
  const response = await apiClient.post<MessageResponse>("/api/v1/auth/verify-email", payload);
  return response.data;
}

export async function fetchMe(): Promise<AuthUser> {
  const response = await apiClient.get<AuthUser>("/api/v1/auth/me");
  return response.data;
}

export interface NeonExchangePayload {
  neon_token: string;
  role?: UserRole;
  phone?: string;
  full_name?: string;
}

export async function exchangeNeonAuthSession(
  payload: NeonExchangePayload,
): Promise<AuthResponse> {
  const response = await apiClient.post<AuthResponse>("/api/v1/auth/neon/exchange", payload);
  return response.data;
}
