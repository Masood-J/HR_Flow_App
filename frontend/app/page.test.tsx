// @vitest-environment jsdom

import { randomBytes } from "node:crypto";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import Home from "./page";

const testPassword = randomBytes(24).toString("base64url");

const alex = {
  id: 1,
  email: "alex@peopleflow.local",
  name: "Alex Kim",
  role: "hr",
  title: "People Lead",
  team: "People",
  initials: "AK",
  status: "Active",
  bio: "",
  joined_at: 1700000000,
};

const phoenix = {
  id: 4,
  email: "phoenix@peopleflow.local",
  name: "Phoenix Baker",
  role: "employee",
  title: "Engineering Lead",
  team: "Engineering",
  initials: "PB",
  status: "Active",
  bio: "",
  joined_at: 1700000000,
};

const noRecentSubmissions = {
  role: "employee",
  counts: { submissions: 0, appreciations_received: 0, badges_earned: 0 },
  recent_submissions: [],
};

const sampleSubmission = {
  record_id: 2,
  id: "PF-2408",
  title: "Flexible hours for the design team",
  type: "Feedback",
  date: "Jan 1, 2025",
  created_at: 1735689600,
  status: "In review",
  summary: "Could we explore a flexible start time?",
  response: null,
  responded_at: null,
  employee_id: 3,
  employee_name: "Olivia Rhye",
  employee_email: "olivia@peopleflow.local",
  employee_title: "Product Designer",
  employee_team: "Design",
  employee_initials: "OR",
};

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response;
}

function addBusinessResponses(fetchMock: ReturnType<typeof vi.fn>, user: typeof alex | typeof phoenix) {
  fetchMock
    .mockResolvedValueOnce(jsonResponse({
      role: user.role,
      counts: user.role === "hr"
        ? { employees: 2, open_submissions: 1, resolved_this_month: 1, appreciations_this_month: 2, pending_invites: 0 }
        : { submissions: 1, appreciations_received: 2, badges_earned: 2 },
      recent_submissions: [],
    }))
    .mockResolvedValueOnce(jsonResponse({ submissions: [] }))
    .mockResolvedValueOnce(jsonResponse({ badges: [] }))
    .mockResolvedValueOnce(jsonResponse({ appreciations: [] }));
}

function fillLoginForm(email: string) {
  fireEvent.change(screen.getByLabelText("Work email"), {
    target: { value: email },
  });
  fireEvent.change(screen.getByLabelText("Password"), {
    target: { value: testPassword },
  });
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("PeopleFlow authenticated role experience", () => {
  it("authenticates HR from the API profile and only shows HR navigation", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ detail: "Not authenticated" }, 401))
      .mockResolvedValueOnce(jsonResponse(alex));
    addBusinessResponses(fetchMock, alex);
    vi.stubGlobal("fetch", fetchMock);

    render(<Home />);
    await screen.findByRole("heading", { name: "Let's get you in." });
    expect(screen.queryByRole("button", { name: /HR team/ })).toBeNull();
    fillLoginForm(alex.email);

    expect(await screen.findByRole("heading", { name: "Good morning, Alex" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Employees" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "My profile" })).toBeNull();
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({
      email: alex.email,
      password: testPassword,
    });
    expect(fetchMock.mock.calls[1][1].credentials).toBe("include");
  });

  it("restores an employee session and displays the authenticated profile", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(jsonResponse(phoenix));
    addBusinessResponses(fetchMock, phoenix);
    vi.stubGlobal("fetch", fetchMock);

    render(<Home />);
    expect(await screen.findByRole("heading", { name: "Good morning, Phoenix" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "My profile" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Employees" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "My profile" }));
    expect(await screen.findByRole("heading", { name: "Phoenix Baker" })).toBeTruthy();
    expect(screen.getByText("Engineering Lead on the Engineering team.")).toBeTruthy();
  });

  it("loads persisted submissions and creates feedback through the API", async () => {
    const savedSubmission = {
      record_id: 14,
      id: "PF-2409",
      title: "A better meeting rhythm",
      type: "Feedback",
      date: "Jan 1, 2025",
      created_at: 1735689600,
      status: "In review",
      summary: "Could we try a shorter weekly team meeting?",
      response: null,
      responded_at: null,
      employee_id: phoenix.id,
      employee_name: phoenix.name,
      employee_email: phoenix.email,
      employee_title: phoenix.title,
      employee_team: phoenix.team,
      employee_initials: phoenix.initials,
    };
    const fetchMock = vi.fn().mockResolvedValueOnce(jsonResponse(phoenix));
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ ...noRecentSubmissions, counts: { submissions: 0, appreciations_received: 0, badges_earned: 0 } }))
      .mockResolvedValueOnce(jsonResponse({ submissions: [] }))
      .mockResolvedValueOnce(jsonResponse({ badges: [] }))
      .mockResolvedValueOnce(jsonResponse({ appreciations: [] }))
      .mockResolvedValueOnce(jsonResponse(savedSubmission, 201));
    vi.stubGlobal("fetch", fetchMock);

    render(<Home />);
    expect(await screen.findByRole("heading", { name: "Good morning, Phoenix" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "New feedback" }));
    fireEvent.change(screen.getByLabelText("Give it a title"), {
      target: { value: savedSubmission.title },
    });
    fireEvent.change(screen.getByLabelText("Tell us a little more"), {
      target: { value: savedSubmission.summary },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send to HR" }));

    expect(await screen.findByRole("heading", { name: "My submissions" })).toBeTruthy();
    expect(await screen.findByText("PF-2409 · Jan 1, 2025 · Feedback")).toBeTruthy();
    const createCall = fetchMock.mock.calls.find(([url, init]) =>
      url === "http://localhost:8000/api/submissions" && init.method === "POST",
    );
    expect(createCall).toBeTruthy();
    if (!createCall) throw new Error("Expected the submission request to be sent");
    expect(JSON.parse(createCall[1].body)).toEqual({
      title: savedSubmission.title,
      type: "Feedback",
      summary: savedSubmission.summary,
    });
  });

  it("saves HR replies and status updates through the API", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ detail: "Not authenticated" }, 401))
      .mockResolvedValueOnce(jsonResponse(alex))
      .mockResolvedValueOnce(jsonResponse({
        role: "hr",
        counts: { employees: 2, open_submissions: 1, resolved_this_month: 0, appreciations_this_month: 2, pending_invites: 0 },
        recent_submissions: [sampleSubmission],
      }))
      .mockResolvedValueOnce(jsonResponse({ submissions: [sampleSubmission] }))
      .mockResolvedValueOnce(jsonResponse({ badges: [] }))
      .mockResolvedValueOnce(jsonResponse({ appreciations: [] }))
      .mockResolvedValueOnce(jsonResponse({ ...sampleSubmission, status: "Action taken", response: "We’ll explore this with the team." }))
      .mockResolvedValueOnce(jsonResponse({
        role: "hr",
        counts: { employees: 2, open_submissions: 0, resolved_this_month: 1, appreciations_this_month: 2, pending_invites: 0 },
        recent_submissions: [],
      }));
    vi.stubGlobal("fetch", fetchMock);

    render(<Home />);
    await screen.findByRole("heading", { name: "Let's get you in." });
    fillLoginForm(alex.email);
    expect(await screen.findByRole("heading", { name: "Good morning, Alex" })).toBeTruthy();
    await screen.findByText("Flexible hours for the design team");
    fireEvent.click(within(screen.getByRole("navigation", { name: "Main navigation" })).getByRole("button", { name: /Feedback/ }));
    expect(await screen.findByRole("heading", { name: "Feedback & care" })).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/Your response/), {
      target: { value: "We’ll explore this with the team." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save response" }));

    expect(await screen.findByText("Your response has been saved for Olivia Rhye.")).toBeTruthy();
    const updateCall = fetchMock.mock.calls.find(([url, init]) =>
      url === "http://localhost:8000/api/submissions/2" && init.method === "PATCH",
    );
    if (!updateCall) throw new Error("Expected an HR submission update request");
    expect(JSON.parse(updateCall[1].body)).toEqual({
      response: "We’ll explore this with the team.",
      status: "Action taken",
    });
  });

  it("shows a sign-in error and stays logged out after invalid credentials", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ detail: "Not authenticated" }, 401))
      .mockResolvedValueOnce(jsonResponse({ detail: "Invalid email or password" }, 401));
    vi.stubGlobal("fetch", fetchMock);

    render(<Home />);
    await screen.findByRole("heading", { name: "Let's get you in." });
    fillLoginForm(alex.email);

    expect((await screen.findByRole("alert")).textContent).toContain(
      "Invalid email or password",
    );
    expect(screen.queryByRole("button", { name: "Employees" })).toBeNull();
  });

  it("revokes the server session when the user signs out", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse(phoenix))
      .mockResolvedValueOnce(jsonResponse({ ...noRecentSubmissions, counts: { submissions: 0, appreciations_received: 0, badges_earned: 0 } }))
      .mockResolvedValueOnce(jsonResponse({ submissions: [] }))
      .mockResolvedValueOnce(jsonResponse({ badges: [] }))
      .mockResolvedValueOnce(jsonResponse({ appreciations: [] }))
      .mockResolvedValueOnce(jsonResponse({ status: "ok" }));
    vi.stubGlobal("fetch", fetchMock);

    render(<Home />);
    await screen.findByRole("heading", { name: "Good morning, Phoenix" });
    fireEvent.click(screen.getByRole("button", { name: "Sign out Phoenix Baker" }));

    expect(await screen.findByRole("heading", { name: "Let's get you in." })).toBeTruthy();
    const logoutCall = fetchMock.mock.calls.find(([url]) => url === "http://localhost:8000/api/auth/logout");
    if (!logoutCall) throw new Error("Expected the logout request to be sent");
    expect(logoutCall[1].method).toBe("POST");
    expect(logoutCall[1].credentials).toBe("include");
  });
});
