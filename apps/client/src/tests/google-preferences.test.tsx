import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { GooglePreferencesView } from "../components/settings/GooglePreferences";
import type { GoogleStatus } from "../hooks/useGoogle";

const base: GoogleStatus = {
  configured: true,
  connected: false,
  status: "never_connected",
  scopes: [],
  connectedAt: null,
};

describe("GooglePreferencesView (#23)", () => {
  it("offers Connect when never connected", () => {
    const onConnect = vi.fn();
    render(
      <GooglePreferencesView
        status={base}
        onConnect={onConnect}
        onDisconnect={vi.fn()}
      />,
    );
    expect(screen.getByText(/connect google to import/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^connect google$/i }));
    expect(onConnect).toHaveBeenCalledTimes(1);
  });

  it("offers Reconnect with disconnected copy after revocation/expiry", () => {
    render(
      <GooglePreferencesView
        status={{ ...base, status: "disconnected" }}
        onConnect={vi.fn()}
        onDisconnect={vi.fn()}
      />,
    );
    expect(screen.getByText(/google is disconnected/i)).toBeInTheDocument();
    expect(screen.getByText(/reconnect google/i)).toBeInTheDocument();
  });

  it("shows Disconnect (no Connect) while connected and fires the callback", () => {
    const onDisconnect = vi.fn();
    render(
      <GooglePreferencesView
        status={{ ...base, connected: true, status: "connected" }}
        onConnect={vi.fn()}
        onDisconnect={onDisconnect}
      />,
    );
    expect(screen.getByText(/connected — you can import/i)).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /^connect google$/i }),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /disconnect google/i }));
    expect(onDisconnect).toHaveBeenCalledTimes(1);
  });

  it("explains the feature is off when the server has no Google config", () => {
    render(
      <GooglePreferencesView
        status={{ ...base, configured: false }}
        onConnect={vi.fn()}
        onDisconnect={vi.fn()}
      />,
    );
    expect(
      screen.getByText(/isn't configured on this server/i),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /^connect google$/i }),
    ).not.toBeInTheDocument();
  });

  it("shows a checking state while the status loads", () => {
    render(
      <GooglePreferencesView
        status={undefined}
        onConnect={vi.fn()}
        onDisconnect={vi.fn()}
      />,
    );
    expect(screen.getByText(/checking google connection/i)).toBeInTheDocument();
  });
});
