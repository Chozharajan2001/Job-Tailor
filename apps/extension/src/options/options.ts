/**
 * Options page: connection config + per-platform toggles.
 *
 * The "test connection" probe POSTs a deliberately empty draft to
 * /applications/from-extension: 401 means the key is bad, 400 means the key
 * passed auth and only the (intentionally invalid) body was rejected — a
 * valid-key signal without needing a separate whoami endpoint. No job or
 * application can be created by this probe; the Zod guard rejects first.
 *
 * M11: the raw key + URL live in chrome.storage.local (device-only). Older
 * installs kept them in sync, so load prefers local with a sync fallback
 * and save migrates (writes local, clears the sync copies).
 */
import {
  apiBaseOrigin,
  hasApiBaseOriginChanged,
  isValidApiBase,
  normalizeApiBase,
} from "../utils/api-base.js";

const PLATFORMS = ["greenhouse", "lever", "ashby", "workday"] as const;
type PlatformId = (typeof PLATFORMS)[number];

const apiBaseEl = document.getElementById("apiBase") as HTMLInputElement | null;
const apiKeyEl = document.getElementById("apiKey") as HTMLInputElement | null;
const msgEl = document.getElementById("msg");

/** AUD-45: origin currently stored; updated on load and on save. */
let savedApiBase = "";

function confirmOriginChange(nextRaw: string): boolean {
  if (!hasApiBaseOriginChanged(savedApiBase, nextRaw)) return true;
  const origin = apiBaseOrigin(nextRaw) ?? nextRaw;
  return window.confirm(
    `Send your API key to this server?\n\n${origin}\n\nOnly confirm if this is your JobTailor server. Changing the server URL sends your key to the new origin.`,
  );
}

void load();

document.getElementById("save")?.addEventListener("click", () => {
  const apiBase = apiBaseEl?.value.trim() ?? "";
  const apiKey = apiKeyEl?.value.trim() ?? "";
  if (apiBase && !isValidApiBase(apiBase)) {
    flash("Server URL must be https, or http only on localhost", false);
    return;
  }
  if (apiBase && !confirmOriginChange(apiBase)) {
    flash("Cancelled - server URL unchanged", false);
    return;
  }
  void chrome.storage.local
    .set({ apiBase, apiKey })
    .then(() => chrome.storage.sync.remove(["apiBase", "apiKey"]))
    .then(
      () => {
        savedApiBase = apiBase;
        flash("Saved", true);
      },
      () => flash("Saved", true),
    );
});

document
  .getElementById("test")
  ?.addEventListener("click", () => void testConnection());

document
  .getElementById("copilotEnabled")
  ?.addEventListener("change", (event) => {
    const checked = (event.target as HTMLInputElement).checked;
    void chrome.storage.sync.set({ copilotEnabled: checked });
  });

async function load(): Promise<void> {
  // M11 migration: local first, sync fallback for pre-migration installs.
  const local = await chrome.storage.local.get(["apiBase", "apiKey"]);
  const synced =
    !local.apiBase || !local.apiKey
      ? await chrome.storage.sync.get([
          "apiBase",
          "apiKey",
          "enabledPlatforms",
          "alwaysAddPlatforms",
          "copilotEnabled",
        ])
      : await chrome.storage.sync.get([
          "enabledPlatforms",
          "alwaysAddPlatforms",
          "copilotEnabled",
        ]);
  const data = { ...synced, ...local };
  savedApiBase = typeof data.apiBase === "string" ? data.apiBase : "";
  if (apiBaseEl) apiBaseEl.value = (data.apiBase as string) ?? "";
  if (apiKeyEl) apiKeyEl.value = (data.apiKey as string) ?? "";

  const enabled = (data.enabledPlatforms ?? {}) as Partial<
    Record<PlatformId, boolean>
  >;
  const always = (data.alwaysAddPlatforms ?? {}) as Partial<
    Record<PlatformId, boolean>
  >;

  const copilotEl = document.getElementById(
    "copilotEnabled",
  ) as HTMLInputElement | null;
  if (copilotEl) copilotEl.checked = data.copilotEnabled !== false;

  const tbody = document.getElementById("platforms");
  for (const id of PLATFORMS) {
    const row = document.createElement("tr");
    row.append(
      labelCell(id, cap(id)),
      checkboxCell(`enabled-${id}`, enabled[id] !== false),
    );
    const alwaysCell = checkboxCell(`always-${id}`, always[id] === true);
    row.append(alwaysCell);
    tbody?.append(row);
  }
  tbody?.addEventListener("change", () => void persistToggles());
}

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function labelCell(id: string, text: string): HTMLTableCellElement {
  const td = document.createElement("td");
  td.textContent = text;
  td.dataset.platform = id;
  return td;
}

function checkboxCell(inputId: string, checked: boolean): HTMLTableCellElement {
  const td = document.createElement("td");
  const input = document.createElement("input");
  input.type = "checkbox";
  input.id = inputId;
  input.checked = checked;
  td.append(input);
  return td;
}

async function persistToggles(): Promise<void> {
  const enabled: Partial<Record<PlatformId, boolean>> = {};
  const always: Partial<Record<PlatformId, boolean>> = {};
  for (const id of PLATFORMS) {
    enabled[id] =
      (document.getElementById(`enabled-${id}`) as HTMLInputElement | null)
        ?.checked ?? true;
    always[id] =
      (document.getElementById(`always-${id}`) as HTMLInputElement | null)
        ?.checked ?? false;
  }
  await chrome.storage.sync.set({
    enabledPlatforms: enabled,
    alwaysAddPlatforms: always,
  });
}

async function testConnection(): Promise<void> {
  const apiBase = apiBaseEl?.value.trim() ?? "";
  const apiKey = apiKeyEl?.value.trim() ?? "";
  if (!apiBase || !apiKey)
    return flash("Enter both URL and API key first", false);
  if (!isValidApiBase(apiBase))
    return flash("Server URL must be https, or http only on localhost", false);
  // The probe sends x-api-key to the entered origin even before saving,
  // so an origin change needs the same confirmation as on save.
  if (!confirmOriginChange(apiBase))
    return flash("Cancelled - server URL unchanged", false);
  try {
    const res = await fetch(
      `${normalizeApiBase(apiBase)}/applications/from-extension`,
      {
        method: "POST",
        headers: { "content-type": "application/json", "x-api-key": apiKey },
        body: JSON.stringify({ probe: true }),
      },
    );
    if (res.status === 401 || res.status === 503) {
      return flash(`Server rejected the key (HTTP ${res.status})`, false);
    }
    if (res.status === 400) {
      return flash("Connected — API key is valid", true);
    }
    return flash(`Unexpected response (HTTP ${res.status})`, false);
  } catch (err) {
    return flash(`Cannot reach server: ${String(err)}`, false);
  }
}

function flash(text: string, ok: boolean): void {
  if (!msgEl) return;
  msgEl.textContent = text;
  msgEl.className = ok ? "ok" : "err";
  setTimeout(() => {
    msgEl.textContent = "";
    msgEl.className = "";
  }, 4000);
}
