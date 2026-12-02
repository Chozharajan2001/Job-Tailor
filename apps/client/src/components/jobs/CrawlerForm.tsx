interface CrawlerFormProps {
  ingestUrlInput: string;
  onIngestUrlChange: (value: string) => void;
  pending: boolean;
  onSubmit: () => void;
}

/**
 * JobsPage left-column crawler extraction. Presentational: URL in,
 * submit out. The URL input gains an accessible name (same gap fixed
 * on the sibling panels).
 */
export function CrawlerForm({
  ingestUrlInput,
  onIngestUrlChange,
  pending,
  onSubmit,
}: CrawlerFormProps) {
  return (
    <div className="bg-white border rounded-xl p-5 shadow-sm space-y-3">
      <h3 className="font-semibold text-sm">🌐 Index Job via URL</h3>
      <p className="text-xs text-muted-foreground">
        Paste a link to any public company job page to crawl, extract meta
        JSON-LD details, and register.
      </p>
      <div className="space-y-2">
        <input
          type="text"
          placeholder="https://lever.co/company/job-id..."
          value={ingestUrlInput}
          onChange={(e) => onIngestUrlChange(e.target.value)}
          aria-label="Job page URL"
          className="w-full px-3 py-1.5 border rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-primary"
        />
        <button
          disabled={pending || !ingestUrlInput.trim()}
          onClick={onSubmit}
          className="w-full py-2 bg-primary text-white text-xs font-semibold rounded-lg hover:bg-primary/95 disabled:opacity-50 cursor-pointer block transition-colors text-center"
        >
          {pending ? "Crawling & Parsing..." : "Index Job URL"}
        </button>
      </div>
    </div>
  );
}
