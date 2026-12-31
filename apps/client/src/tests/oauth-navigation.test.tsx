import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const spies = vi.hoisted(() => ({
  connectUrl: "javascript:alert(1)",
  toastError: vi.fn(),
}));

vi.mock("react-hot-toast", () => ({
  toast: { error: spies.toastError, success: vi.fn() },
}));

vi.mock("../hooks/useGoogle", () => ({
  useGoogleStatus: () => ({
    data: {
      data: {
        configured: true,
        connected: false,
        status: "never_connected",
        scopes: [],
        connectedAt: null,
      },
    },
  }),
  fetchGoogleConnectUrl: vi.fn(async () => spies.connectUrl),
  fetchGooglePickerToken: vi.fn(),
  useDisconnectGoogle: () => ({ mutate: vi.fn(), isPending: false }),
  useGoogleImport: () => ({ mutate: vi.fn(), isPending: false }),
}));

vi.mock("../lib/googlePicker", () => ({ pickGoogleDoc: vi.fn() }));

import GooglePreferences from "../components/settings/GooglePreferences";
import GoogleImportButton from "../components/GoogleImportButton";

/**
 * AUD-46: server-supplied OAuth connect URLs are navigated to only when
 * they survive sanitizeUrl as https. A tampered/odd response (here a
 * javascript: URL, then plain http) must surface an error, not navigate.
 */
describe("Google OAuth navigation (AUD-46)", () => {
  beforeEach(() => {
    spies.connectUrl = "javascript:alert(1)";
    spies.toastError.mockReset();
  });

  it("GooglePreferences does not navigate to a javascript: connect URL", async () => {
    const before = window.location.href;
    render(<GooglePreferences />);
    fireEvent.click(screen.getByRole("button", { name: /^connect google$/i }));
    await waitFor(() =>
      expect(spies.toastError).toHaveBeenCalledWith(
        expect.stringContaining("invalid Google connection URL"),
      ),
    );
    expect(window.location.href).toBe(before);
  });

  it("GooglePreferences rejects plain-http connect URLs (https-only)", async () => {
    spies.connectUrl = "http://auth.example/connect";
    const before = window.location.href;
    render(<GooglePreferences />);
    fireEvent.click(screen.getByRole("button", { name: /^connect google$/i }));
    await waitFor(() =>
      expect(spies.toastError).toHaveBeenCalledWith(
        expect.stringContaining("invalid Google connection URL"),
      ),
    );
    expect(window.location.href).toBe(before);
  });

  it("GoogleImportButton does not navigate to a javascript: connect URL", async () => {
    const before = window.location.href;
    render(<GoogleImportButton />);
    fireEvent.click(
      screen.getByRole("button", { name: /connect google docs/i }),
    );
    await waitFor(() =>
      expect(spies.toastError).toHaveBeenCalledWith(
        expect.stringContaining("invalid Google connection URL"),
      ),
    );
    expect(window.location.href).toBe(before);
  });

  it("GoogleImportButton navigates to an https connect URL", async () => {
    spies.connectUrl = "https://auth.example/connect?feature=docs";
    // jsdom does not perform external navigation; stub location to
    // observe the assignment the component makes.
    const originalLocation = window.location;
    const stubLocation = { href: "http://localhost:3000/" };
    Object.defineProperty(window, "location", {
      configurable: true,
      value: stubLocation,
    });
    try {
      render(<GoogleImportButton />);
      fireEvent.click(
        screen.getByRole("button", { name: /connect google docs/i }),
      );
      await waitFor(() =>
        expect(stubLocation.href).toBe(
          "https://auth.example/connect?feature=docs",
        ),
      );
    } finally {
      Object.defineProperty(window, "location", {
        configurable: true,
        value: originalLocation,
      });
    }
  });
});
