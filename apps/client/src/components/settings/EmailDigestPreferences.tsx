import { SkeletonBlock } from "../ui/Loading";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Mail } from "lucide-react";
import { toast } from "react-hot-toast";
import { api } from "../../services/api";
import {
  buildEmailDigestUpdatePayload,
  emailDigestPrefsEqual,
  normalizeEmailDigestPreferences,
  EMAIL_DIGEST_FREQUENCY_OPTIONS,
  type EmailDigestFrequency,
} from "../../utils/emailDigestPrefs";

/**
 * Email digest preferences (#6): daily/weekly matched-jobs digest,
 * sent by the server scheduler. Stored server-side via
 * GET/PUT /auth/me/email-digest.
 */
export default function EmailDigestPreferences() {
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ["email-digest-prefs"],
    queryFn: () => api.get<{ emailDigest: unknown }>("/auth/me/email-digest"),
  });

  const serverEmailDigest = data?.data?.emailDigest;
  const saved = normalizeEmailDigestPreferences(serverEmailDigest);
  const [enabled, setEnabled] = useState(saved.enabled);
  const [frequency, setFrequency] = useState<EmailDigestFrequency>(
    saved.frequency,
  );

  useEffect(() => {
    setEnabled(saved.enabled);
    setFrequency(saved.frequency);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serverEmailDigest]);

  const saveMutation = useMutation({
    mutationFn: () =>
      api.put(
        "/auth/me/email-digest",
        buildEmailDigestUpdatePayload({ enabled, frequency }),
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["email-digest-prefs"] });
      toast.success("Digest preferences saved.");
    },
    onError: () => toast.error("Could not save digest preferences."),
  });

  const dirty = !emailDigestPrefsEqual(
    { enabled, frequency },
    { enabled: saved.enabled, frequency: saved.frequency },
  );

  return (
    <div className="bg-white rounded-xl border p-5 shadow-sm space-y-3">
      <h2 className="font-semibold flex items-center gap-2">
        <Mail className="w-4 h-4" /> Email digest
      </h2>
      {isLoading ? (
        <SkeletonBlock className="h-16" />
      ) : (
        <>
          <label className="flex items-center gap-2 text-sm cursor-pointer">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              className="w-4 h-4 cursor-pointer"
            />
            Send me new matched jobs by email
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <label
              htmlFor="digest-frequency"
              className="text-sm text-muted-foreground"
            >
              Frequency
            </label>
            <select
              id="digest-frequency"
              value={frequency}
              disabled={!enabled}
              onChange={(e) =>
                setFrequency(e.target.value as EmailDigestFrequency)
              }
              className="px-3 py-2 border rounded-lg text-sm disabled:opacity-50 cursor-pointer"
            >
              {EMAIL_DIGEST_FREQUENCY_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={!dirty || saveMutation.isPending}
              onClick={() => saveMutation.mutate()}
              className="px-4 py-2 bg-primary text-white text-sm font-semibold rounded-lg hover:bg-primary/90 disabled:opacity-50 cursor-pointer"
            >
              {saveMutation.isPending ? "Saving..." : "Save preferences"}
            </button>
          </div>
          <p className="text-xs text-muted-foreground">
            Digests include only new matches you have not been sent before.
            {saved.lastSent
              ? ` Last digest sent ${new Date(saved.lastSent).toLocaleDateString()}.`
              : ""}
          </p>
        </>
      )}
    </div>
  );
}
