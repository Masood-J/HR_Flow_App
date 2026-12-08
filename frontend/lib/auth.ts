export type UserRole = "hr" | "employee";

export type AuthenticatedUser = {
  id: number;
  email: string;
  name: string;
  role: UserRole;
  title: string;
  team: string;
  initials: string;
  status: string;
  bio: string;
  joined_at: number;
};

export type Submission = {
  record_id: number;
  id: string;
  title: string;
  type: "Feedback" | "Complaint" | "Appreciation";
  date: string;
  created_at: number;
  status: "In review" | "Resolved" | "Action taken";
  summary: string;
  response: string | null;
  responded_at: number | null;
  employee_id: number;
  employee_name: string;
  employee_email: string;
  employee_title: string;
  employee_team: string;
  employee_initials: string;
};

export type Badge = {
  id: number;
  slug: string;
  name: string;
  description: string;
  tone: string;
  earned_count: number;
};

export type Appreciation = {
  id: number;
  sender_name: string;
  recipient_name: string;
  recipient_id: number;
  recipient_team: string;
  recipient_email: string;
  recipient_initials: string;
  badge_slug: string;
  badge_name: string;
  badge_tone: string;
  message: string;
  created_at: number;
  date: string;
};

export type DashboardData = {
  role: UserRole;
  counts: Record<string, number>;
  recent_submissions: Submission[];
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

export async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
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

export function getDashboard(): Promise<DashboardData> {
  return requestJson<DashboardData>("/api/dashboard");
}

export async function getSubmissions(): Promise<Submission[]> {
  const result = await requestJson<{ submissions: Submission[] }>("/api/submissions");
  return result.submissions;
}

export function createSubmission(
  submission: Pick<Submission, "title" | "type" | "summary"> & {
    recipient_email?: string;
    badge_slug?: string;
  },
): Promise<Submission> {
  return requestJson<Submission>("/api/submissions", {
    method: "POST",
    body: JSON.stringify(submission),
  });
}

export function updateSubmission(
  recordId: number,
  updates: Partial<Pick<Submission, "title" | "summary" | "status" | "response">>,
): Promise<Submission> {
  return requestJson<Submission>(`/api/submissions/${recordId}`, {
    method: "PATCH",
    body: JSON.stringify(updates),
  });
}

export function getEmployees(): Promise<{
  employees: AuthenticatedUser[];
  total: number;
  active: number;
  on_leave: number;
  pending_invites: number;
}> {
  return requestJson("/api/employees");
}

export function createEmployee(employee: {
  name: string;
  email: string;
  title: string;
  team: string;
}): Promise<AuthenticatedUser> {
  return requestJson<AuthenticatedUser>("/api/employees", {
    method: "POST",
    body: JSON.stringify(employee),
  });
}

export function updateEmployee(
  employeeId: number,
  updates: { title?: string; team?: string; status?: "Active" | "On leave" | "Inactive" },
): Promise<AuthenticatedUser> {
  return requestJson<AuthenticatedUser>(`/api/employees/${employeeId}`, {
    method: "PATCH",
    body: JSON.stringify(updates),
  });
}

export function updateProfile(profile: { name?: string; bio?: string }): Promise<AuthenticatedUser> {
  return requestJson<AuthenticatedUser>("/api/profile", {
    method: "PATCH",
    body: JSON.stringify(profile),
  });
}

export async function getBadges(): Promise<Badge[]> {
  const result = await requestJson<{ badges: Badge[] }>("/api/badges");
  return result.badges;
}

export async function getAppreciations(): Promise<Appreciation[]> {
  const result = await requestJson<{ appreciations: Appreciation[] }>("/api/appreciations");
  return result.appreciations;
}

export function createAppreciation(appreciation: {
  recipient_email: string;
  badge_slug: string;
  message: string;
}): Promise<Appreciation> {
  return requestJson<Appreciation>("/api/appreciations", {
    method: "POST",
    body: JSON.stringify(appreciation),
  });
}

export type PeopleReport = {
  months: { month: string; feedback_count: number; other_count: number }[];
  teams: { name: string; submissions: number; participation_percent: number }[];
  metrics: {
    people_shared_percent: number;
    average_response_days: number;
    closed_percent: number;
    appreciations: number;
  };
};

export function getReports(): Promise<PeopleReport> {
  return requestJson<PeopleReport>("/api/reports");
}
