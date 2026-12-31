import { describe, it, expect, vi, beforeEach } from "vitest";
import React from "react";
import { render, screen, act, fireEvent } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";

const verifyEmail = vi.fn();
const resendVerificationEmail = vi.fn();

vi.mock("../services/auth", () => ({
  authService: {
    verifyEmail: (...args: unknown[]) => verifyEmail(...args),
    resendVerificationEmail: (...args: unknown[]) =>
      resendVerificationEmail(...args),
  },
}));

const VerifyEmailPage = (await import("../pages/VerifyEmailPage")).default;

/** ApiError-shaped network failure (status 0 is how api.ts normalizes fetch failures). */
const networkError = {
  response: { status: 0, data: null },
  message: "Network error \u2014 please check your connection and try again.",
};

const invalidTokenError = {
  response: {
    status: 400,
    data: {
      error: { code: "INVALID_VERIFICATION_TOKEN", message: "bad token" },
    },
  },
};

function renderPage(): void {
  render(
    <MemoryRouter initialEntries={["/verify-email/tok-123"]}>
      <Routes>
        <Route path="/verify-email/:token" element={<VerifyEmailPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

async function drain(cycles = 15): Promise<void> {
  for (let i = 0; i < cycles; i++) {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
  }
}

/**
 * M6 / H6 companion: the auto-verify effect re-fires whenever isLoading drops
 * while success is still false, so a rejected token retried forever. The page
 * must stop after a bounded number of attempts and hand control to the user.
 *
 * AUD-50: after transient/network auto-verify failures exhaust the auto
 * attempts, the page must show a manual Retry button and the resend form
 * (even though a token is present and no email is known). Network errors
 * must not count against the invalid-token cap.
 */
describe("VerifyEmailPage retry bound", () => {
  beforeEach(() => {
    verifyEmail.mockReset();
    resendVerificationEmail.mockReset();
    resendVerificationEmail.mockResolvedValue({});
  });

  it("gives up after a few failed attempts instead of looping", async () => {
    verifyEmail.mockRejectedValue(invalidTokenError);

    await act(async () => {
      renderPage();
    });

    // Drain enough cycles that an unbounded retry loop would blow past the cap.
    await drain();

    expect(verifyEmail.mock.calls.length).toBeGreaterThan(0);
    expect(verifyEmail.mock.calls.length).toBeLessThanOrEqual(3);
    expect(
      await screen.findByText(/invalid or expired verification token/i),
    ).toBeInTheDocument();
  });

  it("shows manual retry + resend after network failures exhaust auto attempts, and manual retry can succeed", async () => {
    let calls = 0;
    verifyEmail.mockImplementation(async () => {
      calls += 1;
      if (calls <= 3) throw networkError;
      return {};
    });

    await act(async () => {
      renderPage();
    });
    await drain();

    // Auto attempts exhausted on transient failures, with no invalid-token verdict.
    expect(calls).toBe(3);
    expect(await screen.findByText(/network error/i)).toBeInTheDocument();
    expect(
      screen.queryByText(/invalid or expired verification token/i),
    ).not.toBeInTheDocument();

    // Manual retry is available (network errors did not burn the invalid cap) and works.
    const retryButton = await screen.findByRole("button", {
      name: /retry verification/i,
    });
    await act(async () => {
      fireEvent.click(retryButton);
    });

    expect(await screen.findByText(/email verified!/i)).toBeInTheDocument();
    expect(verifyEmail.mock.calls.length).toBe(4);
  });

  it("treats raw fetch TypeErrors as network failures too", async () => {
    let calls = 0;
    verifyEmail.mockImplementation(async () => {
      calls += 1;
      if (calls <= 3) throw new TypeError("Failed to fetch");
      return {};
    });

    await act(async () => {
      renderPage();
    });
    await drain();

    expect(calls).toBe(3);
    const retryButton = await screen.findByRole("button", {
      name: /retry verification/i,
    });
    await act(async () => {
      fireEvent.click(retryButton);
    });
    expect(await screen.findByText(/email verified!/i)).toBeInTheDocument();
  });

  it("shows the resend-by-email form after exhaustion even with a token present, and resend works", async () => {
    verifyEmail.mockRejectedValue(networkError);

    await act(async () => {
      renderPage();
    });
    await drain();

    const input = await screen.findByPlaceholderText("you@example.com");
    fireEvent.change(input, { target: { value: "person@example.com" } });

    const resendButton = await screen.findByRole("button", {
      name: /resend verification email/i,
    });
    await act(async () => {
      fireEvent.click(resendButton);
    });

    expect(resendVerificationEmail).toHaveBeenCalledWith("person@example.com");
    expect(
      await screen.findByText(/new verification link has been sent/i),
    ).toBeInTheDocument();
  });

  it("does not offer manual retry once the invalid-token cap is spent, but still offers resend", async () => {
    verifyEmail.mockRejectedValue(invalidTokenError);

    await act(async () => {
      renderPage();
    });
    await drain();

    expect(verifyEmail.mock.calls.length).toBe(3);
    expect(
      screen.queryByRole("button", { name: /retry verification/i }),
    ).not.toBeInTheDocument();
    expect(
      await screen.findByPlaceholderText("you@example.com"),
    ).toBeInTheDocument();
  });
});
