import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../services/api";
import { queryKeys } from "../lib/queryKeys";

/**
 * Learned Answers Vault hooks (#19). The vault is explicit memory:
 * entries are created only when the user saves one (Settings UI now,
 * extension corrections under #14) - the match endpoint reads it.
 */
export type AnswerScope = "global" | "company" | "job";
export type AnswerSource = "user-typed" | "correction" | "ai-suggested";

export interface AnswerEntry {
  id: string;
  question: string;
  answer: string;
  scope: AnswerScope;
  scopeId: string | null;
  source: AnswerSource;
  usageCount: number;
  lastUsedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AnswerInput {
  question: string;
  answer: string;
  scope?: AnswerScope;
  scopeId?: string;
  source?: AnswerSource;
}

/** Saved answers list. retry:false matches the analytics/google hooks. */
export function useAnswerVaultList() {
  return useQuery({
    queryKey: queryKeys.answers.list(),
    queryFn: () => api.get<AnswerEntry[]>("/answers"),
    retry: false,
  });
}

function useInvalidateAnswers() {
  const queryClient = useQueryClient();
  return () =>
    queryClient.invalidateQueries({ queryKey: queryKeys.answers.list() });
}

export function useCreateAnswer() {
  const invalidate = useInvalidateAnswers();
  return useMutation({
    mutationFn: (input: AnswerInput) =>
      api.post<AnswerEntry>("/answers", input),
    onSuccess: invalidate,
  });
}

export function useUpdateAnswer() {
  const invalidate = useInvalidateAnswers();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: Partial<AnswerInput> }) =>
      api.put<AnswerEntry>(`/answers/${id}`, input),
    onSuccess: invalidate,
  });
}

export function useDeleteAnswer() {
  const invalidate = useInvalidateAnswers();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/answers/${id}`),
    onSuccess: invalidate,
  });
}

export function useDeleteAllAnswers() {
  const invalidate = useInvalidateAnswers();
  return useMutation({
    mutationFn: () => api.delete("/answers"),
    onSuccess: invalidate,
  });
}
