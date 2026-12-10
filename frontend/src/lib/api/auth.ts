import { apiRequest } from "./client";
import type { AuthResponse, User } from "./types";

export const authApi = {
  register(input: { email: string; password: string; name?: string }) {
    return apiRequest<AuthResponse>("/api/auth/register", {
      method: "POST",
      json: input,
    });
  },

  login(input: { email: string; password: string }) {
    return apiRequest<AuthResponse>("/api/auth/login", {
      method: "POST",
      json: input,
    });
  },

  logout() {
    return apiRequest<void>("/api/auth/logout", { method: "POST" });
  },

  me() {
    return apiRequest<{ user: User }>("/api/auth/me");
  },

  updateProfile(input: { name?: string | null }) {
    return apiRequest<{ user: User }>("/api/auth/me", {
      method: "PATCH",
      json: input,
    });
  },

  changePassword(input: { currentPassword: string; newPassword: string }) {
    return apiRequest<AuthResponse>("/api/auth/change-password", {
      method: "POST",
      json: input,
    });
  },
};
