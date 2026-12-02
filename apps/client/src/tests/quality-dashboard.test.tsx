import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { QualityDashboard } from "../components/jobs/QualityDashboard";

const analyticsData = {
  totalQueries: 42,
  ctr: 0.125,
  clicks: 5,
  importRate: 0.05,
  imports: 2,
  verificationStates: { verified: 10, unverified: 5, failed: 2, suspicious: 1 },
  topQueries: [{ query: "react", count: 7 }],
  sourceHealth: [
    {
      _id: "s1",
      name: "Greenhouse Acme",
      baseUrl: "https://boards-api.greenhouse.io",
      sourceType: "public_job_page",
      ghostTagged: 1,
      trustScore: 0.8,
      states: { verified: 8, failed: 1, suspicious: 0 },
    },
  ],
};

describe("QualityDashboard extraction", () => {
  it("renders metrics, verification, queries and source health", () => {
    render(
      <QualityDashboard
        analyticsData={analyticsData}
        verifying={false}
        onVerifyLinks={() => {}}
        onRegisterSource={() => {}}
        onTrustOverride={() => {}}
      />,
    );
    expect(screen.getByText(/Search Quality/i)).toBeInTheDocument();
    expect(screen.getByText("42")).toBeInTheDocument();
    expect(screen.getByText("Greenhouse Acme")).toBeInTheDocument();
    expect(screen.getByText(/Top Search Queries/i)).toBeInTheDocument();
  });

  it("wires verify, register and trust override actions", () => {
    const onVerify = vi.fn();
    const onRegister = vi.fn();
    const onTrust = vi.fn();
    render(
      <QualityDashboard
        analyticsData={analyticsData}
        verifying={false}
        onVerifyLinks={onVerify}
        onRegisterSource={onRegister}
        onTrustOverride={onTrust}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /verify links now/i }));
    expect(onVerify).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: /register source/i }));
    expect(onRegister).toHaveBeenCalledTimes(1);
    const input = screen.getByPlaceholderText("0.80");
    fireEvent.change(input, { target: { value: "0.9" } });
    fireEvent.blur(input);
    expect(onTrust).toHaveBeenCalledWith({ id: "s1", trustScore: 0.9 });
  });

  it("shows a loading state with no data", () => {
    render(
      <QualityDashboard
        analyticsData={null}
        verifying={false}
        onVerifyLinks={() => {}}
        onRegisterSource={() => {}}
        onTrustOverride={() => {}}
      />,
    );
    expect(screen.getByText(/loading analytics/i)).toBeInTheDocument();
  });
});
