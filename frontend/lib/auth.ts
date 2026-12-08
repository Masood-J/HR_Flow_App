export type UserRole = "hr" | "employee";

export type AuthenticatedUser = {
  id: number;
  email: string;
  name: string;
  role: UserRole;
  title: string;
  team: string;
  initials: string;
};

const localApiHost = typeof window === "undefined" ? "localhost" : window.location.hostname;
const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL ?? `http://${localApiHost}:8000`;

class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...init?.headers,
    },
  });

  if (!response.ok) {
    const body: unknown = await response.json().catch(() => null);
    const detail =
      typeof body === "object" && body !== null && "detail" in body
        ? body.detail
        : null;
    throw new ApiError(
      typeof detail === "string" ? detail : "The request could not be completed.",
      response.status,
    );
  }

  return response.json() as Promise<T>;
}

export async function getCurrentUser(): Promise<AuthenticatedUser | null> {
  try {
    return await requestJson<AuthenticatedUser>("/api/auth/me");
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      return null;
    }
    throw error;
  }
}

export function signIn(email: string, password: string): Promise<AuthenticatedUser> {
  return requestJson<AuthenticatedUser>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
}

export function signOut(): Promise<{ status: "ok" }> {
  return requestJson<{ status: "ok" }>("/api/auth/logout", { method: "POST" });
}
