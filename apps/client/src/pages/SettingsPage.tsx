import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../services/api";
import { toast } from "react-hot-toast";
import { KeyRound, Copy, Trash2, Plus } from "lucide-react";
import EmailDigestPreferences from "../components/settings/EmailDigestPreferences";
import GamificationPreferences from "../components/settings/GamificationPreferences";
import GooglePreferences from "../components/settings/GooglePreferences";
import AnswerVaultPreferences from "../components/settings/AnswerVaultPreferences";
import { SkeletonBlock } from "../components/ui/Loading";

interface ApiKeyRow {
  id: string;
  name: string;
  prefix: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

export default function SettingsPage() {
  const queryClient = useQueryClient();
  const [name, setName] = useState("Chrome extension");
  const [rawOnce, setRawOnce] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["apikeys"],
    queryFn: () => api.get<{ keys: ApiKeyRow[] }>("/apikeys"),
  });

  const issueMutation = useMutation({
    mutationFn: (keyName: string) =>
      api.post<{ key: string; id: string; prefix: string; name: string }>(
        "/apikeys",
        { name: keyName },
      ),
    onSuccess: (res) => {
      setRawOnce(res.data.key);
      setName("");
      queryClient.invalidateQueries({ queryKey: ["apikeys"] });
      toast.success("API key issued — copy it now, it is shown once.");
    },
    onError: (err: unknown) => {
      const msg =
        (err as { message?: string })?.message || "Failed to issue key.";
      toast.error(msg);
    },
  });

  const revokeMutation = useMutation({
    mutationFn: (id: string) => api.patch(`/apikeys/${id}/revoke`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["apikeys"] });
      toast.success("Key revoked.");
    },
  });

  const keys = data?.data?.keys ?? [];

  function copyRaw() {
    if (!rawOnce) return;
    void navigator.clipboard?.writeText(rawOnce).then(
      () => toast.success("Copied."),
      () => toast.error("Copy failed — select the key manually."),
    );
  }

  return (
    <div className="p-8 max-w-3xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Settings — API keys</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Issue a per-device <code>jtk_…</code> key for the Chrome extension.
          The raw value is shown once; only the prefix is stored for display.
          Changing your password revokes all keys.
        </p>
      </div>

      <EmailDigestPreferences />

      <GamificationPreferences />

      <GooglePreferences />

      <AnswerVaultPreferences />

      {rawOnce && (
        <div
          role="status"
          className="bg-amber-50 border border-amber-200 rounded-xl p-4 space-y-2"
        >
          <p className="text-sm font-semibold text-amber-900">
            Copy this key now — it will never be shown again.
          </p>
          <div className="flex items-center gap-2">
            <code className="flex-1 text-xs bg-white border rounded-lg px-3 py-2 break-all">
              {rawOnce}
            </code>
            <button
              type="button"
              onClick={copyRaw}
              aria-label="Copy API key"
              className="p-2 rounded-lg border hover:bg-white cursor-pointer"
            >
              <Copy className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setRawOnce(null)}
              className="px-3 py-2 text-xs font-semibold rounded-lg border hover:bg-white cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      <div className="bg-white rounded-xl border p-5 shadow-sm space-y-3">
        <h2 className="font-semibold flex items-center gap-2">
          <KeyRound className="w-4 h-4" /> Issue a key
        </h2>
        <div className="flex gap-2">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Work laptop extension"
            aria-label="Key name"
            className="flex-1 px-3 py-2 border rounded-lg text-sm"
          />
          <button
            type="button"
            disabled={!name.trim() || issueMutation.isPending}
            onClick={() => issueMutation.mutate(name.trim())}
            className="flex items-center gap-1.5 px-4 py-2 bg-primary text-white text-sm font-semibold rounded-lg disabled:opacity-50 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            {issueMutation.isPending ? "Issuing…" : "Issue key"}
          </button>
        </div>
        <p className="text-xs text-muted-foreground">
          Paste it into the extension Options page. Test there: 400 means valid,
          401/503 means bad key.
        </p>
      </div>

      <div className="bg-white rounded-xl border p-5 shadow-sm space-y-3">
        <h2 className="font-semibold">Your keys</h2>
        {isLoading ? (
          <SkeletonBlock className="h-16" />
        ) : keys.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No keys yet — issue one above to connect the extension.
          </p>
        ) : (
          <ul className="space-y-2">
            {keys.map((k) => (
              <li
                key={k.id}
                className="flex items-center gap-3 border rounded-xl px-4 py-3"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold truncate">{k.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {k.prefix}… ·{" "}
                    {k.revokedAt
                      ? `revoked ${new Date(k.revokedAt).toLocaleDateString()}`
                      : k.lastUsedAt
                        ? `last used ${new Date(k.lastUsedAt).toLocaleDateString()}`
                        : "never used"}
                  </p>
                </div>
                {!k.revokedAt && (
                  <button
                    type="button"
                    onClick={() => revokeMutation.mutate(k.id)}
                    aria-label={`Revoke ${k.name}`}
                    className="p-2 rounded-lg text-red-600 hover:bg-red-50 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
