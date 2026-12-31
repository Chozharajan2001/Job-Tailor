import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const spies = vi.hoisted(() => ({
  approve: vi.fn(),
  send: vi.fn(),
  compose: vi.fn(),
  find: vi.fn(),
  approvePending: false,
  gmailConnected: true,
  connectUrl: "https://auth.example/connect",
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
        connected: spies.gmailConnected,
        status: spies.gmailConnected ? "connected" : "never_connected",
        scopes: spies.gmailConnected
          ? [
              "https://www.googleapis.com/auth/gmail.compose",
              "https://www.googleapis.com/auth/gmail.send",
              "https://www.googleapis.com/auth/gmail.readonly",
            ]
          : [],
        connectedAt: null,
      },
    },
  }),
  fetchGoogleConnectUrl: vi.fn(),
  fetchGooglePickerToken: vi.fn(),
  useDisconnectGoogle: () => ({ mutate: vi.fn(), isPending: false }),
  useGoogleImport: () => ({ mutate: vi.fn(), isPending: false }),
  useGoogleExport: () => ({ mutate: vi.fn(), isPending: false }),
}));

vi.mock("../hooks/useJobPilot", () => {
  const mutation = (fn: (id: string) => void, isPending = false) => ({
    mutate: fn,
    isPending,
  });
  return {
    useContacts: () => ({
      data: {
        data: [
          {
            id: "c1",
            firstName: "Priya",
            lastName: "Sharma",
            email: "priya@acme.com",
            linkedinUrl: null,
            company: "Acme Corp",
            title: "Senior Frontend Engineer",
            source: "linkedin-csv",
            lastContactedAt: null,
          },
        ],
      },
    }),
    useCreateContact: () => mutation(vi.fn()),
    useImportContacts: () => mutation(vi.fn()),
    useDeleteContact: () => mutation(vi.fn()),
    useJobOptions: () => ({
      data: {
        data: {
          jobs: [
            {
              _id: "j1",
              companyName: "Acme Corp",
              jobTitle: "Senior Frontend Engineer",
            },
            {
              _id: "j2",
              companyName: "Globex",
              jobTitle: "Product Designer",
            },
          ],
        },
      },
    }),
    useFindReferrals: () => mutation(spies.find),
    useOutreachList: () => ({
      data: {
        data: [
          {
            id: "o1",
            contactId: "c1",
            jobId: "j1",
            status: "draft",
            subject: "Referral request: Senior Frontend Engineer at Acme Corp",
            body: "Hi Priya, ...",
            followUpBody: null,
            autoAnswerBody: null,
            gmailThreadId: null,
            openCount: 0,
            clickCount: 0,
            attachmentAttached: false,
            sentAt: null,
            followUpDueAt: null,
          },
        ],
      },
    }),
    useComposeOutreach: () => mutation(spies.compose),
    useApproveOutreach: () => mutation(spies.approve, spies.approvePending),
    useSendOutreach: () => mutation(spies.send),
    usePollReplies: () => mutation(vi.fn()),
    useCreateFollowUp: () => mutation(vi.fn()),
    useSendFollowUp: () => mutation(vi.fn()),
    useCloseOutreach: () => mutation(vi.fn()),
    useOutreachDetail: () => ({ data: undefined }),
  };
});

vi.mock("../services/api", () => ({
  api: { get: vi.fn(async () => ({ data: { url: spies.connectUrl } })) },
}));

import JobPilotPage from "../pages/JobPilotPage";

describe("JobPilotPage (#15)", () => {
  beforeEach(() => {
    spies.approvePending = false;
    spies.gmailConnected = true;
    spies.connectUrl = "https://auth.example/connect";
    spies.toastError.mockReset();
    spies.find.mockReset();
    spies.approve.mockReset();
    spies.compose.mockReset();
  });
  it("renders contacts, gmail-connected state and outreach actions", () => {
    render(<JobPilotPage />);
    expect(screen.getByText(/jobpilot/i)).toBeInTheDocument();
    expect(screen.getByText(/gmail connected/i)).toBeInTheDocument();
    expect(screen.queryByText(/connect gmail/i)).not.toBeInTheDocument();
    expect(screen.getByText(/priya sharma/i)).toBeInTheDocument();
    expect(
      screen.getByText(/referral request: senior frontend engineer/i),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByText(/approve pitch/i));
    expect(spies.approve).toHaveBeenCalledWith("o1", expect.anything());
  });

  it("send is not offered before approval (draft state)", () => {
    render(<JobPilotPage />);
    expect(screen.queryByText(/^send$/i)).not.toBeInTheDocument();
  });

  it("clears referral matches when the job changes (AUD-22)", () => {
    const match = {
      contact: {
        id: "c1",
        firstName: "Priya",
        lastName: "Sharma",
        email: "priya@acme.com",
        linkedinUrl: null,
        company: "Acme Corp",
        title: "Senior Frontend Engineer",
        source: "linkedin-csv",
        lastContactedAt: null,
      },
      score: 9,
      reasons: ["Same company"],
    };
    spies.find.mockImplementationOnce(
      (
        _jobId: string,
        opts: { onSuccess: (res: { data: unknown[] }) => void },
      ) => {
        opts.onSuccess({ data: [match] });
      },
    );
    render(<JobPilotPage />);
    fireEvent.change(screen.getByLabelText(/job for referral search/i), {
      target: { value: "j1" },
    });
    fireEvent.click(screen.getByRole("button", { name: /find people/i }));
    expect(
      screen.getByRole("button", { name: /compose pitch/i }),
    ).toBeInTheDocument();
    // Changing job must not leave the old job's matches composable
    // against the new job.
    fireEvent.change(screen.getByLabelText(/job for referral search/i), {
      target: { value: "j2" },
    });
    expect(
      screen.queryByRole("button", { name: /compose pitch/i }),
    ).not.toBeInTheDocument();
  });

  it("does not navigate to a non-https Gmail connect URL (AUD-46)", async () => {
    spies.gmailConnected = false;
    spies.connectUrl = "javascript:alert(1)";
    const before = window.location.href;
    render(<JobPilotPage />);
    fireEvent.click(screen.getByRole("button", { name: /connect gmail/i }));
    await waitFor(() =>
      expect(spies.toastError).toHaveBeenCalledWith(
        expect.stringContaining("invalid Gmail connection URL"),
      ),
    );
    expect(window.location.href).toBe(before);
  });

  it("rejects plain-http Gmail connect URLs (AUD-46 https-only OAuth)", async () => {
    spies.gmailConnected = false;
    spies.connectUrl = "http://auth.example/connect";
    const before = window.location.href;
    render(<JobPilotPage />);
    fireEvent.click(screen.getByRole("button", { name: /connect gmail/i }));
    await waitFor(() =>
      expect(spies.toastError).toHaveBeenCalledWith(
        expect.stringContaining("invalid Gmail connection URL"),
      ),
    );
    expect(window.location.href).toBe(before);
  });

  it("navigates to an https Gmail connect URL (AUD-46)", async () => {
    spies.gmailConnected = false;
    spies.connectUrl = "https://auth.example/connect?feature=gmail";
    // jsdom does not perform external navigation; stub location to
    // observe the assignment the component makes.
    const originalLocation = window.location;
    const stubLocation = { href: "http://localhost:3000/" };
    Object.defineProperty(window, "location", {
      configurable: true,
      value: stubLocation,
    });
    try {
      render(<JobPilotPage />);
      fireEvent.click(screen.getByRole("button", { name: /connect gmail/i }));
      await waitFor(() =>
        expect(stubLocation.href).toBe(
          "https://auth.example/connect?feature=gmail",
        ),
      );
    } finally {
      Object.defineProperty(window, "location", {
        configurable: true,
        value: originalLocation,
      });
    }
  });

  it("disables Approve while its mutation is pending (AUD-22)", () => {
    spies.approvePending = true;
    render(<JobPilotPage />);
    expect(
      screen.getByRole("button", { name: /approve pitch/i }),
    ).toBeDisabled();
  });
});
