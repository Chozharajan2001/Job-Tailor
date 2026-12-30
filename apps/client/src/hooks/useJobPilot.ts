import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../services/api";
import { queryKeys } from "../lib/queryKeys";

/**
 * JobPilot hooks (#15): referral contacts, finder, and the outreach
 * lifecycle (compose -> approve -> send -> replies -> follow-up).
 * Nothing sends without the explicit approve step in the UI; reply
 * auto-answers are drafts reviewed before the follow-up send.
 */
export interface ReferralContact {
  id: string;
  firstName: string;
  lastName: string | null;
  email: string | null;
  linkedinUrl: string | null;
  company: string | null;
  title: string | null;
  source: string;
  lastContactedAt: string | null;
}

export interface ReferralMatch {
  contact: ReferralContact;
  score: number;
  reasons: string[];
}

export type OutreachStatus =
  | "draft"
  | "approved"
  | "sent"
  | "replied_positive"
  | "replied_negative"
  | "replied_question"
  | "follow_up_due"
  | "follow_up_sent"
  | "closed";

export interface ReferralOutreach {
  id: string;
  contactId: string;
  jobId: string | null;
  status: OutreachStatus;
  subject: string;
  body: string;
  followUpBody: string | null;
  autoAnswerBody: string | null;
  gmailThreadId: string | null;
  openCount: number;
  clickCount: number;
  attachmentAttached: boolean;
  sentAt: string | null;
  followUpDueAt: string | null;
}

export interface OutreachMessageView {
  direction: "in" | "out";
  body: string;
  classification?: string;
  createdAt: string;
}

export interface JobOption {
  _id: string;
  companyName: string;
  jobTitle: string;
}

export function useContacts() {
  return useQuery({
    queryKey: queryKeys.referrals.contacts(),
    queryFn: () => api.get<ReferralContact[]>("/referrals/contacts"),
    retry: false,
  });
}

export function useJobOptions() {
  return useQuery({
    queryKey: queryKeys.jobs.picker(100),
    queryFn: () =>
      api.get<{ jobs: JobOption[] }>("/jobs", { limit: 100, page: 1 }),
    retry: false,
  });
}

export function useOutreachList() {
  return useQuery({
    queryKey: queryKeys.referrals.outreach(),
    queryFn: () => api.get<ReferralOutreach[]>("/referrals/outreach"),
    retry: false,
  });
}

export function useOutreachDetail(id: string | null) {
  return useQuery({
    queryKey: ["referrals", "outreach", id],
    queryFn: () =>
      api.get<{ outreach: ReferralOutreach; messages: OutreachMessageView[] }>(
        `/referrals/outreach/${id}`,
      ),
    enabled: Boolean(id),
    retry: false,
  });
}

function useInvalidate(key: () => readonly unknown[]) {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: key() });
}

export function useCreateContact() {
  const invalidate = useInvalidate(queryKeys.referrals.contacts);
  return useMutation({
    mutationFn: (input: {
      firstName: string;
      lastName?: string;
      email?: string;
      linkedinUrl?: string;
      company?: string;
      title?: string;
    }) => api.post<ReferralContact>("/referrals/contacts", input),
    onSuccess: invalidate,
  });
}

export function useImportContacts() {
  const invalidate = useInvalidate(queryKeys.referrals.contacts);
  return useMutation({
    mutationFn: (csv: string) =>
      api.post<{
        created: number;
        skippedDuplicates: number;
        skippedInvalid: number;
      }>("/referrals/contacts/import", { csv }),
    onSuccess: invalidate,
  });
}

export function useDeleteContact() {
  const invalidate = useInvalidate(queryKeys.referrals.contacts);
  return useMutation({
    mutationFn: (id: string) => api.delete(`/referrals/contacts/${id}`),
    onSuccess: invalidate,
  });
}

export function useFindReferrals() {
  return useMutation({
    mutationFn: (jobId: string) =>
      api.post<ReferralMatch[]>("/referrals/find", { jobId }),
  });
}

function useOutreachMutation(action: string, body?: Record<string, unknown>) {
  const invalidate = useInvalidate(queryKeys.referrals.outreach);
  return useMutation({
    mutationFn: (id: string) =>
      body
        ? api.post<ReferralOutreach>(
            `/referrals/outreach/${id}/${action}`,
            body,
          )
        : api.post<ReferralOutreach>(`/referrals/outreach/${id}/${action}`),
    onSuccess: invalidate,
  });
}

export function useComposeOutreach() {
  const invalidate = useInvalidate(queryKeys.referrals.outreach);
  return useMutation({
    mutationFn: (input: { jobId: string; contactId: string }) =>
      api.post<ReferralOutreach>("/referrals/outreach/compose", input),
    onSuccess: invalidate,
  });
}

export const useApproveOutreach = () => useOutreachMutation("approve");
export const useSendOutreach = () => useOutreachMutation("send");
export const usePollReplies = () => useOutreachMutation("poll-replies");
export const useCreateFollowUp = () => useOutreachMutation("follow-up");
export const useSendFollowUp = () => useOutreachMutation("send-follow-up");
export const useCloseOutreach = () => useOutreachMutation("close");
