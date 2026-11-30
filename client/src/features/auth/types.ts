export type UserRole = "CUSTOMER" | "MANAGER" | "KITCHEN";

export type AuthUser = {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  createdAt?: string;
};

export type Credentials = { email: string; password: string };
export type RegistrationData = Credentials & { name: string };
export type ProfileUpdate = { name: string; email: string };
export type AuthResponse = { token: string; user: AuthUser };
export type AuthFailure = { message: string; unauthorized?: boolean };

export const AUTH_TOKEN_KEY = "mealsync.auth.token";

export const ROLE_HOME_PATH: Record<UserRole, string> = {
  CUSTOMER: "/menu",
  MANAGER: "/manager",
  KITCHEN: "/kitchen",
};

export const ROLE_LABEL: Record<UserRole, string> = {
  CUSTOMER: "Korisnik",
  MANAGER: "Voditelj",
  KITCHEN: "Kuhinja",
};
