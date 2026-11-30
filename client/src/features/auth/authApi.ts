import { apiGet, apiPatch, apiPost } from "../../app/api";
import type { AuthResponse, AuthUser, Credentials, ProfileUpdate, RegistrationData } from "./types";

export function login(credentials: Credentials) {
  return apiPost<AuthResponse>("/api/auth/login", credentials);
}

export function register(data: RegistrationData) {
  return apiPost<AuthResponse>("/api/auth/register", data);
}

export function fetchProfile(token: string) {
  return apiGet<AuthUser>("/api/profile", token);
}

export function saveProfile(token: string, data: ProfileUpdate) {
  return apiPatch<AuthUser>("/api/profile", data, token);
}
