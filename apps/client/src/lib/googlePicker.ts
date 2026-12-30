/**
 * Google Picker loader (#23). Loads the Picker API lazily (only when
 * the user actually imports), scopes the Docs view, and resolves with
 * the picked file id - or null when the user cancels. The picked file
 * grant is what lets the server's drive.file scope read that one Doc;
 * nothing here can mutate the original.
 */
interface PickerDocument {
  id: string;
}
interface PickerCallbackData {
  action: string;
  docs?: PickerDocument[];
}
interface PickerBuilderLike {
  setOAuthToken(token: string): PickerBuilderLike;
  setDeveloperKey(key: string): PickerBuilderLike;
  addView(viewId: string): PickerBuilderLike;
  setTitle(title: string): PickerBuilderLike;
  setCallback(cb: (data: PickerCallbackData) => void): PickerBuilderLike;
  build(): { setVisible(visible: boolean): void };
}
interface GooglePickerNamespace {
  picker: {
    PickerBuilder: new () => PickerBuilderLike;
    ViewId: { DOCS: string };
    Action: { PICKED: string; CANCEL: string };
  };
}
interface GapiLike {
  load(api: string, onLoad: () => void): void;
}

declare global {
  interface Window {
    gapi?: GapiLike;
    google?: GooglePickerNamespace;
  }
}

let pickerScriptPromise: Promise<void> | null = null;

function loadPickerScript(): Promise<void> {
  if (!pickerScriptPromise) {
    pickerScriptPromise = new Promise<void>((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://apis.google.com/js/api.js";
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () =>
        reject(new Error("Could not load the Google Picker script."));
      document.head.appendChild(script);
    });
  }
  return pickerScriptPromise;
}

export async function pickGoogleDoc(
  accessToken: string,
  apiKey: string,
): Promise<string | null> {
  await loadPickerScript();
  const gapi = window.gapi;
  const google = window.google;
  if (!gapi || !google) {
    throw new Error("Google Picker is unavailable in this browser.");
  }
  await new Promise<void>((resolve) => gapi.load("picker", resolve));
  return new Promise<string | null>((resolve) => {
    const picker = new google.picker.PickerBuilder()
      .setOAuthToken(accessToken)
      .setDeveloperKey(apiKey)
      .addView(google.picker.ViewId.DOCS)
      .setTitle("Choose your master resume")
      .setCallback((data: PickerCallbackData) => {
        if (data.action === google.picker.Action.PICKED) {
          resolve(data.docs?.[0]?.id ?? null);
        } else if (data.action === google.picker.Action.CANCEL) {
          resolve(null);
        }
      })
      .build();
    picker.setVisible(true);
  });
}
