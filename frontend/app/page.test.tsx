// @vitest-environment jsdom

import { randomBytes } from "node:crypto";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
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
};

const phoenix = {
  id: 4,
  email: "phoenix@peopleflow.local",
  name: "Phoenix Baker",
  role: "employee",
  title: "Engineering Lead",
  team: "Engineering",
  initials: "PB",
};

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response;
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
    vi.stubGlobal("fetch", fetchMock);

    render(<Home />);
    expect(await screen.findByRole("heading", { name: "Good morning, Phoenix" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "My profile" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Employees" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "My profile" }));
    expect(await screen.findByRole("heading", { name: "Phoenix Baker" })).toBeTruthy();
    expect(screen.getByText("Engineering Lead on the Engineering team.")).toBeTruthy();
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
      .mockResolvedValueOnce(jsonResponse({ status: "ok" }));
    vi.stubGlobal("fetch", fetchMock);

    render(<Home />);
    await screen.findByRole("heading", { name: "Good morning, Phoenix" });
    fireEvent.click(screen.getByRole("button", { name: "Sign out Phoenix Baker" }));

    expect(await screen.findByRole("heading", { name: "Let's get you in." })).toBeTruthy();
    expect(fetchMock.mock.calls[1][0]).toBe("http://localhost:8000/api/auth/logout");
    expect(fetchMock.mock.calls[1][1].method).toBe("POST");
    expect(fetchMock.mock.calls[1][1].credentials).toBe("include");
  });
});
