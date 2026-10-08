import { useState } from "react";

export function RegisterSourceModal({
  onClose,
  onSubmit,
  isLoading,
}: {
  onClose: () => void;
  onSubmit: (data: any) => void;
  isLoading: boolean;
}) {
  const [form, setForm] = useState({
    name: "",
    sourceType: "public_job_page",
    baseUrl: "",
    crawlFrequency: 1440,
    extractionStrategy: "json_ld",
    trustScore: 1.0,
  });

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.name.trim() || !form.baseUrl.trim()) {
      alert("Please fill in all required fields");
      return;
    }
    onSubmit(form);
  }

  return (
    <div
      className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        className="bg-white rounded-2xl shadow-2xl w-full max-w-md"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-6 border-b flex justify-between items-center bg-gray-50">
          <h2 className="text-lg font-bold">Register Ingestion Source</h2>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 text-xl font-bold leading-none"
          >
            &times;
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1">
              Source Name *
            </label>
            <input
              type="text"
              placeholder="e.g. YCombinator Jobs"
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              className="w-full px-4 py-2 border rounded-lg text-sm bg-white"
              required
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">
              Source Type *
            </label>
            <select
              value={form.sourceType}
              onChange={(e) =>
                setForm((f) => ({ ...f, sourceType: e.target.value }))
              }
              className="w-full px-4 py-2 border rounded-lg text-sm bg-white"
            >
              <option value="public_job_page">Crawler / Public Job Page</option>
              <option value="manual_paste">Manual Paste Only</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">Base URL *</label>
            <input
              type="url"
              placeholder="https://www.workatastartup.com/jobs"
              value={form.baseUrl}
              onChange={(e) =>
                setForm((f) => ({ ...f, baseUrl: e.target.value }))
              }
              className="w-full px-4 py-2 border rounded-lg text-sm bg-white"
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium mb-1">
                Crawl Freq (mins)
              </label>
              <input
                type="number"
                min={0}
                value={form.crawlFrequency}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    crawlFrequency: parseInt(e.target.value) || 1440,
                  }))
                }
                className="w-full px-4 py-2 border rounded-lg text-sm bg-white"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">
                Trust Score (0-1)
              </label>
              <input
                type="number"
                step="0.05"
                min="0"
                max="1"
                value={form.trustScore}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    trustScore: parseFloat(e.target.value) || 1.0,
                  }))
                }
                className="w-full px-4 py-2 border rounded-lg text-sm bg-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">
              Extraction Strategy
            </label>
            <select
              value={form.extractionStrategy}
              onChange={(e) =>
                setForm((f) => ({ ...f, extractionStrategy: e.target.value }))
              }
              className="w-full px-4 py-2 border rounded-lg text-sm bg-white"
            >
              <option value="json_ld">JSON-LD Metadata</option>
              <option value="html_metadata">HTML Metadata Scraper</option>
              <option value="manual_input">Manual Input Format</option>
            </select>
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm text-muted-foreground hover:text-foreground cursor-pointer font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isLoading}
              className="px-6 py-2 bg-primary text-white text-sm font-semibold rounded-lg hover:bg-primary/95 disabled:opacity-50 cursor-pointer shadow-sm shadow-primary/10"
            >
              {isLoading ? "Registering..." : "Register Source"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
