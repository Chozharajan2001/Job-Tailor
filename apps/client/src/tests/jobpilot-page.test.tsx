import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";

const spies = vi.hoisted(() => ({
  approve: vi.fn(),
  send: vi.fn(),
  compose: vi.fn(),
  find: vi.fn(),
}));

vi.mock("../hooks/useGoogle", () => ({
  useGoogleStatus: () => ({
    data: {
      data: {
        configured: true,
        connected: true,
        status: "connected",
        scopes: [
          "https://www.googleapis.com/auth/gmail.compose",
          "https://www.googleapis.com/auth/gmail.send",
          "https://www.googleapis.com/auth/gmail.readonly",
        ],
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
  const mutation = (fn: (id: string) => void) => ({
    mutate: fn,
    isPending: false,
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
    useApproveOutreach: () => mutation(spies.approve),
    useSendOutreach: () => mutation(spies.send),
    usePollReplies: () => mutation(vi.fn()),
    useCreateFollowUp: () => mutation(vi.fn()),
    useSendFollowUp: () => mutation(vi.fn()),
    useCloseOutreach: () => mutation(vi.fn()),
    useOutreachDetail: () => ({ data: undefined }),
  };
});

vi.mock("../services/api", () => ({
  api: { get: vi.fn(async () => ({ data: { url: "https://auth.example" } })) },
}));

import JobPilotPage from "../pages/JobPilotPage";

describe("JobPilotPage (#15)", () => {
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
});
