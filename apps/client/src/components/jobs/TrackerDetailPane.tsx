import { JobDetailPanel } from "./JobDetailPanel";
import type { ComponentProps } from "react";

type PanelProps = ComponentProps<typeof JobDetailPanel>;

interface TrackerDetailPaneProps {
  selectedJob: PanelProps["job"] | null | undefined;
  parsing: boolean;
  attaching: boolean;
  resumes: PanelProps["resumes"];
  onParse: () => void;
  onCreateApplication: () => void;
  onQuickATSCheck: () => void;
  onAttachResume: (resumeId: string) => void;
}

/**
 * JobsPage tracker-tab detail extraction. Presentational: selection in,
 * parse/create/quick-ATS/attach out. Empty state when nothing selected.
 */
export function TrackerDetailPane({
  selectedJob,
  parsing,
  attaching,
  resumes,
  onParse,
  onCreateApplication,
  onQuickATSCheck,
  onAttachResume,
}: TrackerDetailPaneProps) {
  return (
    <div className="lg:col-span-2">
      {selectedJob ? (
        <JobDetailPanel
          job={selectedJob}
          isParsing={parsing}
          onParse={onParse}
          onCreateApplication={onCreateApplication}
          onQuickATSCheck={onQuickATSCheck}
          resumes={resumes}
          onAttachResume={onAttachResume}
          isAttaching={attaching}
        />
      ) : (
        <div className="border rounded-xl h-[500px] flex items-center justify-center text-muted-foreground">
          <p>Select a job to view details</p>
        </div>
      )}
    </div>
  );
}
