import { SkeletonBlock } from "../ui/Loading";

import { useState } from "react";

import { BookOpenCheck, Download, Pencil, Trash2 } from "lucide-react";

import { toast } from "react-hot-toast";

import {
  useAnswerVaultList,
  useCreateAnswer,
  useDeleteAllAnswers,
  useDeleteAnswer,
  useUpdateAnswer,
  type AnswerEntry,
  type AnswerInput,
  type AnswerScope,
} from "../../hooks/useAnswerVault";

/**

 * Learned Answers Vault preferences (#19) - Settings surface:

 * list/add/edit/delete/delete-all/export the answers JobTailor may

 * remember. Nothing is saved without an explicit action here (or a

 * future explicit "remember this" correction under #14).

 */

const SCOPE_LABELS: Record<AnswerScope, string> = {
  global: "All jobs",

  company: "One company",

  job: "One job",
};

export function AnswerVaultPreferencesView({
  entries,

  onAdd,

  onUpdate,

  onDelete,

  onDeleteAll,

  onExport,
}: {
  entries: AnswerEntry[] | undefined;

  onAdd: (input: AnswerInput) => void;

  onUpdate: (id: string, input: Partial<AnswerInput>) => void;

  onDelete: (id: string) => void;

  onDeleteAll: () => void;

  onExport?: () => void;
}) {
  const [question, setQuestion] = useState("");

  const [answer, setAnswer] = useState("");

  const [scope, setScope] = useState<AnswerScope>("global");

  const [scopeId, setScopeId] = useState("");

  const [editingId, setEditingId] = useState<string | null>(null);

  const [confirmingDeleteAll, setConfirmingDeleteAll] = useState(false);

  function resetForm() {
    setQuestion("");

    setAnswer("");

    setScope("global");

    setScopeId("");

    setEditingId(null);
  }

  function startEdit(entry: AnswerEntry) {
    setEditingId(entry.id);

    setQuestion(entry.question);

    setAnswer(entry.answer);

    setScope(entry.scope);

    setScopeId(entry.scopeId ?? "");
  }

  function submit() {
    const input: AnswerInput = {
      question: question.trim(),

      answer: answer.trim(),

      scope,

      ...(scope !== "global" ? { scopeId: scopeId.trim() } : {}),
    };

    if (!input.question || !input.answer) return;

    if (editingId) {
      onUpdate(editingId, input);
    } else {
      onAdd(input);
    }

    resetForm();
  }

  return (
    <div className="bg-white rounded-xl border p-5 shadow-sm space-y-3">
      <h2 className="font-semibold flex items-center gap-2">
        <BookOpenCheck className="w-4 h-4" /> Remembered answers
      </h2>

      <p className="text-sm text-muted-foreground">
        Answers you choose to remember, reused when an application asks the same
        thing differently. Sensitive questions (salary, date of birth, IDs, bank
        details…) are never stored.
      </p>

      {entries === undefined ? (
        <SkeletonBlock className="h-16" />
      ) : entries.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No remembered answers yet — add one below.
        </p>
      ) : (
        <ul className="space-y-2">
          {entries.map((entry) => (
            <li
              key={entry.id}
              className="flex items-start justify-between gap-3 border rounded-lg p-3"
            >
              <div className="space-y-0.5 min-w-0">
                <p className="text-sm font-medium">{entry.question}</p>

                <p className="text-sm text-muted-foreground break-words">
                  {entry.answer}
                </p>

                <p className="text-xs text-muted-foreground">
                  {SCOPE_LABELS[entry.scope]}
                  {entry.scopeId ? ` · ${entry.scopeId}` : ""} · used{" "}
                  {entry.usageCount}x
                </p>
              </div>

              <div className="flex gap-1 shrink-0">
                <button
                  type="button"
                  aria-label={`Edit answer: ${entry.question}`}
                  onClick={() => startEdit(entry)}
                  className="p-1.5 rounded hover:bg-gray-100 cursor-pointer"
                >
                  <Pencil className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  aria-label={`Delete answer: ${entry.question}`}
                  onClick={() => onDelete(entry.id)}
                  className="p-1.5 rounded hover:bg-red-50 text-red-600 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <div className="space-y-2 border-t pt-3">
        <input
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Application question, e.g. Why do you want to join?"
          aria-label="Saved answer question"
          className="w-full px-3 py-2 border rounded-lg text-sm"
        />

        <textarea
          value={answer}
          onChange={(e) => setAnswer(e.target.value)}
          placeholder="Your answer"
          aria-label="Saved answer text"
          rows={2}
          className="w-full px-3 py-2 border rounded-lg text-sm"
        />

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Answer scope"
            value={scope}
            onChange={(e) => setScope(e.target.value as AnswerScope)}
            className="px-3 py-2 border rounded-lg text-sm"
          >
            <option value="global">All jobs</option>

            <option value="company">One company</option>

            <option value="job">One job</option>
          </select>

          {scope !== "global" && (
            <input
              value={scopeId}
              onChange={(e) => setScopeId(e.target.value)}
              placeholder={scope === "company" ? "Company name" : "Job ID"}
              aria-label="Answer scope value"
              className="flex-1 min-w-40 px-3 py-2 border rounded-lg text-sm"
            />
          )}

          <button
            type="button"
            onClick={submit}
            disabled={!question.trim() || !answer.trim()}
            className="px-4 py-2 bg-primary text-white text-sm font-semibold rounded-lg hover:bg-primary/90 disabled:opacity-50 cursor-pointer"
          >
            {editingId ? "Save changes" : "Remember this answer"}
          </button>

          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="px-3 py-2 text-sm text-muted-foreground hover:text-foreground cursor-pointer"
            >
              Cancel edit
            </button>
          )}
        </div>
      </div>

      {entries && entries.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 border-t pt-3">
          {onExport && (
            <button
              type="button"
              onClick={onExport}
              className="flex items-center gap-1.5 px-3 py-1.5 border rounded-lg text-sm hover:bg-gray-50 cursor-pointer"
            >
              <Download className="w-4 h-4" /> Export JSON
            </button>
          )}

          {!confirmingDeleteAll ? (
            <button
              type="button"
              onClick={() => setConfirmingDeleteAll(true)}
              className="px-3 py-1.5 border border-red-300 text-red-600 rounded-lg text-sm hover:bg-red-50 cursor-pointer"
            >
              Delete all answers
            </button>
          ) : (
            <>
              <span className="text-sm text-red-600">
                Delete all remembered answers? This cannot be undone.
              </span>

              <button
                type="button"
                onClick={() => {
                  onDeleteAll();

                  setConfirmingDeleteAll(false);
                }}
                className="px-3 py-1.5 bg-red-600 text-white rounded-lg text-sm font-semibold hover:bg-red-700 cursor-pointer"
              >
                Yes, delete all
              </button>

              <button
                type="button"
                onClick={() => setConfirmingDeleteAll(false)}
                className="px-3 py-1.5 border rounded-lg text-sm hover:bg-gray-50 cursor-pointer"
              >
                Keep them
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

export default function AnswerVaultPreferences() {
  const { data } = useAnswerVaultList();

  const entries = data?.data;

  const createMutation = useCreateAnswer();

  const updateMutation = useUpdateAnswer();

  const deleteMutation = useDeleteAnswer();

  const deleteAllMutation = useDeleteAllAnswers();

  function onError(err: unknown, fallback: string) {
    toast.error((err as { message?: string })?.message || fallback);
  }

  function exportEntries() {
    if (!entries) return;

    const blob = new Blob([JSON.stringify(entries, null, 2)], {
      type: "application/json",
    });

    const url = URL.createObjectURL(blob);

    const link = document.createElement("a");

    link.href = url;

    link.download = "jobtailor-remembered-answers.json";

    document.body.appendChild(link);

    link.click();

    document.body.removeChild(link);

    URL.revokeObjectURL(url);
  }

  return (
    <AnswerVaultPreferencesView
      entries={entries}
      onAdd={(input) =>
        createMutation.mutate(input, {
          onSuccess: () => toast.success("Answer remembered."),

          onError: (err) => onError(err, "Could not remember that answer."),
        })
      }
      onUpdate={(id, input) =>
        updateMutation.mutate(
          { id, input },

          {
            onSuccess: () => toast.success("Answer updated."),

            onError: (err) => onError(err, "Could not update that answer."),
          },
        )
      }
      onDelete={(id) =>
        deleteMutation.mutate(id, {
          onSuccess: () => toast.success("Answer deleted."),

          onError: (err) => onError(err, "Could not delete that answer."),
        })
      }
      onDeleteAll={() =>
        deleteAllMutation.mutate(undefined, {
          onSuccess: () => toast.success("All remembered answers deleted."),

          onError: (err) => onError(err, "Could not delete all answers."),
        })
      }
      onExport={exportEntries}
    />
  );
}
