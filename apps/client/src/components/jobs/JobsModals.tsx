import type { ComponentProps } from "react";
import { SaveSearchModal } from "./SaveSearchModal";
import { JDPasteModal } from "./JDPasteModal";
import { CreateApplicationFromJobModal } from "./CreateApplicationFromJobModal";
import ResumeUploadModal from "../ResumeUploadModal";
import { RegisterSourceModal } from "./RegisterSourceModal";
import { QuickATSCheckModal } from "./QuickATSCheckModal";

interface JobsModalsProps {
  showSaveSearchModal: boolean;
  saveSearchName: string;
  onSaveSearchNameChange: (value: string) => void;
  submittedQuery: string;
  submittedLocation: string;
  globalWorkType: string;
  saveSearchMutation: ComponentProps<typeof SaveSearchModal>["mutation"];
  onCloseSaveSearch: () => void;
  showJDPasteModal: boolean;
  onSubmitJob: ComponentProps<typeof JDPasteModal>["onSubmit"];
  creatingJob: boolean;
  onCloseJDPaste: () => void;
  showApplicationModal: boolean;
  selectedJob:
    | ComponentProps<typeof CreateApplicationFromJobModal>["job"]
    | null
    | undefined;
  resumes: ComponentProps<typeof CreateApplicationFromJobModal>["resumes"];
  onSubmitApplication: ComponentProps<
    typeof CreateApplicationFromJobModal
  >["onSubmit"];
  creatingApplication: boolean;
  onCloseApplication: () => void;
  showUploadModal: boolean;
  onCloseUpload: () => void;
  onUploadSuccess: (pdfUrl: string) => void;
  showAddSourceModal: boolean;
  onCloseAddSource: () => void;
  onSubmitSource: ComponentProps<typeof RegisterSourceModal>["onSubmit"];
  creatingSource: boolean;
  showQuickATSModal: boolean;
  quickATSMutation: ComponentProps<typeof QuickATSCheckModal>["mutation"];
  onCloseQuickATS: ComponentProps<typeof QuickATSCheckModal>["onClose"];
}

/**
 * JobsPage modal wiring extraction. Presentational shell: flags in,
 * submit/close out. Each dialog already lives in its own component —
 * this only owns the six conditional mounts and their prop plumbing.
 */
export function JobsModals({
  showSaveSearchModal,
  saveSearchName,
  onSaveSearchNameChange,
  submittedQuery,
  submittedLocation,
  globalWorkType,
  saveSearchMutation,
  onCloseSaveSearch,
  showJDPasteModal,
  onSubmitJob,
  creatingJob,
  onCloseJDPaste,
  showApplicationModal,
  selectedJob,
  resumes,
  onSubmitApplication,
  creatingApplication,
  onCloseApplication,
  showUploadModal,
  onCloseUpload,
  onUploadSuccess,
  showAddSourceModal,
  onCloseAddSource,
  onSubmitSource,
  creatingSource,
  showQuickATSModal,
  quickATSMutation,
  onCloseQuickATS,
}: JobsModalsProps) {
  return (
    <>
      {/* Save Search Modal */}
      {showSaveSearchModal && (
        <SaveSearchModal
          name={saveSearchName}
          onNameChange={onSaveSearchNameChange}
          query={submittedQuery}
          location={submittedLocation}
          workType={globalWorkType}
          mutation={saveSearchMutation}
          onClose={onCloseSaveSearch}
        />
      )}

      {/* JD Paste Modal */}
      {showJDPasteModal && (
        <JDPasteModal
          onSubmit={onSubmitJob}
          isLoading={creatingJob}
          onClose={onCloseJDPaste}
        />
      )}

      {/* Create Application Modal */}
      {showApplicationModal && selectedJob && (
        <CreateApplicationFromJobModal
          job={selectedJob}
          resumes={resumes}
          onSubmit={onSubmitApplication}
          isLoading={creatingApplication}
          onClose={onCloseApplication}
        />
      )}

      {/* Resume Upload Modal */}
      {showUploadModal && (
        <ResumeUploadModal
          onClose={onCloseUpload}
          onSuccess={onUploadSuccess}
        />
      )}

      {/* Register Source Modal */}
      {showAddSourceModal && (
        <RegisterSourceModal
          onClose={onCloseAddSource}
          onSubmit={onSubmitSource}
          isLoading={creatingSource}
        />
      )}

      {/* Quick ATS Preview Modal */}
      {showQuickATSModal && (
        <QuickATSCheckModal
          mutation={quickATSMutation}
          onClose={onCloseQuickATS}
        />
      )}
    </>
  );
}
