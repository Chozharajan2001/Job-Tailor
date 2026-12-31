import { useEffect } from "react";
import { CloudUpload, Unplug } from "lucide-react";
import { toast } from "react-hot-toast";
import {
  fetchGoogleConnectUrl,
  useDisconnectGoogle,
  useGoogleStatus,
  type GoogleStatus,
} from "../../hooks/useGoogle";
import { sanitizeUrl } from "../../lib/sanitizeUrl";

/**
 * Google connection preferences (#23) - Settings surface: connect /
 * reconnect / disconnect for Docs import-export (ADR 0005 option B,
 * drive.file scope only). Mirrors GamificationPreferences: a thin
 * container over the hooks plus a pure view for component tests.
 */
export function GooglePreferencesView({
  status,
  onConnect,
  onDisconnect,
  disconnecting = false,
}: {
  status: GoogleStatus | undefined;
  onConnect: () => void;
  onDisconnect: () => void;
  disconnecting?: boolean;
}) {
  return (
    <div className="bg-white rounded-xl border p-5 shadow-sm space-y-3">
      <h2 className="font-semibold flex items-center gap-2">
        <CloudUpload className="w-4 h-4" /> Google Docs
      </h2>
      {status === undefined ? (
        <p className="text-sm text-muted-foreground">
          Checking Google connection…
        </p>
      ) : !status.configured ? (
        <p className="text-sm text-muted-foreground">
          Google Docs import/export isn&apos;t configured on this server yet.
          The server owner needs to set the Google OAuth values (see ADR 0005)
          before it can be connected.
        </p>
      ) : status.status === "connected" ? (
        <>
          <p className="text-sm text-muted-foreground">
            Connected — you can import a master resume from Google Docs and
            export tailored resumes as new Google Docs. Your original Doc is
            never changed.
          </p>
          <button
            type="button"
            onClick={onDisconnect}
            disabled={disconnecting}
            className="flex items-center gap-2 px-4 py-2 border border-red-300 text-red-600 text-sm font-semibold rounded-lg hover:bg-red-50 disabled:opacity-50 cursor-pointer"
          >
            <Unplug className="w-4 h-4" />
            {disconnecting ? "Disconnecting…" : "Disconnect Google"}
          </button>
        </>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            {status.status === "disconnected"
              ? "Google is disconnected (access was revoked or expired). Reconnect to keep importing and exporting Docs."
              : "Connect Google to import your master resume from Google Docs and export tailored resumes as new Google Docs. Your original Doc is never changed."}
          </p>
          <button
            type="button"
            onClick={onConnect}
            className="px-4 py-2 bg-primary text-white text-sm font-semibold rounded-lg hover:bg-primary/90 cursor-pointer"
          >
            {status.status === "disconnected"
              ? "Reconnect Google"
              : "Connect Google"}
          </button>
        </>
      )}
    </div>
  );
}

export default function GooglePreferences() {
  const { data } = useGoogleStatus();
  const disconnectMutation = useDisconnectGoogle();

  // Landing from the OAuth callback: ?google=connected|error, shown once.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const outcome = params.get("google");
    if (outcome === "connected") {
      toast.success("Google connected — Docs import/export is enabled.");
    } else if (outcome === "error") {
      toast.error("Google connection failed or was cancelled.");
    }
    if (outcome) {
      params.delete("google");
      const query = params.toString();
      window.history.replaceState(
        {},
        "",
        `${window.location.pathname}${query ? `?${query}` : ""}`,
      );
    }
  }, []);

  async function connect() {
    try {
      const connectUrl = sanitizeUrl(await fetchGoogleConnectUrl(), "");
      if (!connectUrl.startsWith("https://")) {
        toast.error(
          "Received an invalid Google connection URL from the server.",
        );
        return;
      }
      window.location.href = connectUrl;
    } catch (err) {
      toast.error(
        (err as { message?: string })?.message ||
          "Could not start the Google connection.",
      );
    }
  }

  return (
    <GooglePreferencesView
      status={data?.data}
      onConnect={connect}
      onDisconnect={() =>
        disconnectMutation.mutate(undefined, {
          onSuccess: () => toast.success("Google disconnected."),
          onError: () => toast.error("Could not disconnect Google."),
        })
      }
      disconnecting={disconnectMutation.isPending}
    />
  );
}
