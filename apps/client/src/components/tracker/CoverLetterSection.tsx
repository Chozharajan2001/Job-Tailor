import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FileText } from "lucide-react";
import { api } from "../../services/api";
import { queryKeys } from "../../lib/queryKeys";
import { toast } from "react-hot-toast";
import { sanitizeUrl } from "../../lib/sanitizeUrl";
import {
  coverLetterPath,
  coverLetterPdfPath,
  splitCoverLetterParagraphs,
} from "../../utils/coverLetter";

/**
 * Cover Letter tab content for the application detail modal (#5):
 * generate from profile + parsed JD, edit inline, export PDF via the
 * #4 template engine (server-side, linked resume's template).
 */
export default function CoverLetterSection({
  applicationId,
  initialCoverLetter,
}: {
  applicationId: string;
  initialCoverLetter?: string;
}) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState(initialCoverLetter || "");
  const [isEditing, setIsEditing] = useState(false);

  useEffect(() => {
    setDraft(initialCoverLetter || "");
  }, [initialCoverLetter]);

  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: queryKeys.applications.all() });

  const generateMutation = useMutation({
    mutationFn: () =>
      api.post<{ application: { coverLetter?: string } }>(
        coverLetterPath(applicationId),
      ),
    onSuccess: (response) => {
      setDraft(response.data.application.coverLetter || "");
      setIsEditing(false);
      invalidate();
    },
  });

  const saveMutation = useMutation({
    mutationFn: () =>
      api.put(coverLetterPath(applicationId), { coverLetter: draft }),
    onSuccess: () => {
      setIsEditing(false);
      invalidate();
    },
  });

  const pdfMutation = useMutation({
    mutationFn: () =>
      api.post<{ pdfUrl: string }>(coverLetterPdfPath(applicationId)),
    onSuccess: (response) => {
      const url = response.data.pdfUrl;
      if (url.startsWith("data:")) {
        const link = document.createElement("a");
        link.href = url;
        link.download = "cover-letter.pdf";
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      } else {
        const safeUrl = sanitizeUrl(url, "");
        if (safeUrl) {
          window.open(safeUrl, "_blank", "noopener,noreferrer");
        } else {
          toast.error("Failed to generate PDF. Please try again.");
        }
      }
    },
  });

  const savedText = initialCoverLetter || "";
  const paragraphs = splitCoverLetterParagraphs(isEditing ? draft : draft);
  const showError = generateMutation.isError || saveMutation.isError;
  const busy =
    generateMutation.isPending ||
    saveMutation.isPending ||
    pdfMutation.isPending;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <button
          onClick={() => generateMutation.mutate()}
          disabled={busy}
          className="px-3 py-1.5 bg-primary text-white text-sm rounded-lg hover:bg-primary/90 transition-colors disabled:opacity-50 cursor-pointer font-medium"
        >
          {generateMutation.isPending
            ? "Generating..."
            : savedText
              ? "Regenerate"
              : "Generate Cover Letter"}
        </button>
        {savedText && !isEditing && (
          <button
            onClick={() => setIsEditing(true)}
            className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-sm rounded-lg font-medium transition-colors cursor-pointer"
          >
            Edit
          </button>
        )}
        {savedText && (
          <button
            onClick={() => pdfMutation.mutate()}
            disabled={busy}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-green-600 text-white text-sm rounded-lg hover:bg-green-700 transition-colors disabled:opacity-50 cursor-pointer font-medium"
            title="Export cover letter as PDF (resume template)"
          >
            {pdfMutation.isPending ? (
              <span className="animate-spin inline-block w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full" />
            ) : (
              <FileText className="w-4 h-4" />
            )}
            PDF
          </button>
        )}
      </div>

      {showError && (
        <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
          {generateMutation.isError
            ? "Generation failed. Make sure this job's JD has been parsed first, then try again."
            : "Saving failed. Please try again."}
        </p>
      )}

      {isEditing ? (
        <div className="space-y-2">
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            rows={14}
            aria-label="Cover letter text"
            className="w-full text-sm p-3 border rounded-lg bg-white outline-none resize-y focus:border-primary focus:ring-1 focus:ring-primary/20 text-slate-800 leading-relaxed font-sans"
            placeholder="Write your cover letter..."
          />
          <div className="flex justify-end gap-2">
            <button
              onClick={() => {
                setDraft(savedText);
                setIsEditing(false);
              }}
              className="text-sm px-3 py-1.5 text-muted-foreground hover:text-foreground cursor-pointer font-medium"
            >
              Cancel
            </button>
            <button
              onClick={() => saveMutation.mutate()}
              disabled={saveMutation.isPending || !draft.trim()}
              className="text-sm px-3 py-1.5 bg-primary text-white font-semibold rounded-lg hover:bg-primary/95 cursor-pointer disabled:opacity-50"
            >
              {saveMutation.isPending ? "Saving..." : "Save Changes"}
            </button>
          </div>
        </div>
      ) : paragraphs.length > 0 ? (
        <div className="space-y-3 text-sm leading-relaxed text-slate-800 bg-slate-50/50 border rounded-lg p-4">
          {paragraphs.map((paragraph, index) => (
            <p key={index} className="whitespace-pre-line">
              {paragraph}
            </p>
          ))}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">
          No cover letter yet. Generate one from your profile and the parsed job
          description — it stays truth-bounded to facts in your profile.
        </p>
      )}
    </div>
  );
}
