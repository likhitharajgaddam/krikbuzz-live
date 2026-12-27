import axios from "axios";

function productionBaseUrl(value: string | undefined): string {
  if (!value) {
    if (import.meta.env.DEV) return "http://localhost:4000";
    throw new Error("VITE_API_URL is required");
  }
  if (/^https?:\/\//i.test(value)) return value.replace(/\/$/, "");
  return `https://${value.replace(/\/$/, "")}`;
}

export const api = axios.create({
  baseURL: productionBaseUrl(import.meta.env.VITE_API_URL),
  timeout: 10_000,
});

export function setApiToken(token: string | null): void {
  if (token) api.defaults.headers.common.Authorization = `Bearer ${token}`;
  else delete api.defaults.headers.common.Authorization;
}

export function getErrorMessage(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const message = error.response?.data?.error?.message;
    if (typeof message === "string") return message;
  }
  return error instanceof Error ? error.message : "Unexpected error";
}
