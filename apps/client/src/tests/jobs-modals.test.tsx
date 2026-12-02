import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { JobsModals } from "../components/jobs/JobsModals";

const selectedJob = {
  _id: "j1",
  jobTitle: "Backend Engineer",
  companyName: "Stripe",
};

function baseProps(over: Record<string, unknown> = {}) {
  return {
    showSaveSearchModal: false,
    saveSearchName: "",
    onSaveSearchNameChange: () => {},
    submittedQuery: "",
    submittedLocation: "",
    globalWorkType: "all",
    saveSearchMutation: { isPending: false, mutate: () => {} },
    onCloseSaveSearch: () => {},
    showJDPasteModal: false,
    onSubmitJob: () => {},
    creatingJob: false,
    onCloseJDPaste: () => {},
    showApplicationModal: false,
    selectedJob: null,
    resumes: [],
    onSubmitApplication: () => {},
    creatingApplication: false,
    onCloseApplication: () => {},
    showUploadModal: false,
    onCloseUpload: () => {},
    onUploadSuccess: () => {},
    showAddSourceModal: false,
    onCloseAddSource: () => {},
    onSubmitSource: () => {},
    creatingSource: false,
    showQuickATSModal: false,
    quickATSMutation: { isPending: false, data: null, error: null },
    onCloseQuickATS: () => {},
    ...over,
  };
}

function renderModals(props: Record<string, unknown> = {}) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      {/* @ts-expect-error test doubles stand in for mutation objects */}
      <JobsModals {...baseProps(props)} />
    </QueryClientProvider>,
  );
}

describe("JobsModals extraction", () => {
  it("renders nothing when all flags are off", () => {
    const { container } = renderModals();
    expect(container).toBeEmptyDOMElement();
  });

  it("opens the save-search modal with wiring", () => {
    const onClose = vi.fn();
    renderModals({ showSaveSearchModal: true, onCloseSaveSearch: onClose });
    expect(screen.getAllByText("Save Search Alert").length).toBeGreaterThan(0);
    fireEvent.click(screen.getAllByRole("button", { name: /close/i })[0]!);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("opens the create-application modal for the selected job", () => {
    const onSubmit = vi.fn();
    renderModals({
      showApplicationModal: true,
      selectedJob,
      onSubmitApplication: onSubmit,
    });
    expect(
      screen.getAllByText("Create Application").length,
    ).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/Backend Engineer at Stripe/)).toBeInTheDocument();
  });
});
