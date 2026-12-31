import { useState } from "react";
import { FileText } from "lucide-react";
import { toast } from "react-hot-toast";
import {
  fetchGoogleConnectUrl,
  fetchGooglePickerToken,
  useGoogleImport,
  useGoogleStatus,
} from "../hooks/useGoogle";
import { pickGoogleDoc } from "../lib/googlePicker";
import { sanitizeUrl } from "../lib/sanitizeUrl";

/**
 * "Import from Google Docs" button (#23) for the Master Profile page.
 * Behaviour follows the connection status (ADR 0005):
 * - not configured on the server -> disabled with an explanation
 * - not connected -> starts the Google connect flow
 * - connected -> opens the Picker (needs VITE_GOOGLE_PICKER_API_KEY),
 *   then imports the picked Doc through the server parse path
 */
export default function GoogleImportButton() {
  const { data } = useGoogleStatus();
  const importMutation = useGoogleImport();
  const [busy, setBusy] = useState(false);
  const status = data?.data;
  const pickerApiKey = import.meta.env.VITE_GOOGLE_PICKER_API_KEY as
    | string
    | undefined;

  const disabledReason = !status
    ? "Checking Google connection…"
    : !status.configured
      ? "Google Docs isn't configured on this server yet"
      : status.connected && !pickerApiKey
        ? "Set VITE_GOOGLE_PICKER_API_KEY to enable the Google file picker"
        : undefined;

  async function handleClick() {
    if (disabledReason || busy) return;
    try {
      setBusy(true);
      if (!status?.connected) {
        const connectUrl = sanitizeUrl(await fetchGoogleConnectUrl(), "");
        if (!connectUrl.startsWith("https://")) {
          toast.error(
            "Received an invalid Google connection URL from the server.",
          );
          return;
        }
        window.location.href = connectUrl;
        return;
      }
      const accessToken = await fetchGooglePickerToken();
      const fileId = await pickGoogleDoc(accessToken, pickerApiKey ?? "");
      if (!fileId) return;
      importMutation.mutate(fileId, {
        onSuccess: () =>
          toast.success("Google Doc imported into your profile."),
        onError: (err) =>
          toast.error(
            (err as { message?: string })?.message ||
              "Could not import that Google Doc.",
          ),
      });
    } catch (err) {
      toast.error(
        (err as { message?: string })?.message ||
          "Could not start the Google import.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={Boolean(disabledReason) || busy || importMutation.isPending}
      title={disabledReason}
      className="flex items-center gap-2 px-4 py-2 bg-white border-2 border-primary text-primary text-sm font-semibold rounded-lg hover:bg-primary/5 shadow-sm transition-all cursor-pointer disabled:opacity-50"
    >
      <FileText className="w-4 h-4" />
      {busy || importMutation.isPending
        ? "Importing…"
        : status?.connected
          ? "Import from Google Docs"
          : "Connect Google Docs"}
    </button>
  );
}
