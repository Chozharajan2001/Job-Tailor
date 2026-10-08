import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FileText, Plus, X } from "lucide-react";
import { api } from "../../services/api";
import ResumeUploadModal from "../ResumeUploadModal";
import { Modal } from "../ui/Modal";
import { IResume } from "../../pages/jobs/jobs-shared";

export function JDPasteModal({
  onSubmit,
  isLoading,
  onClose,
}: {
  onSubmit: (data: {
    companyName: string;
    jobTitle: string;
    location: string;
    workType: string;
    employmentType: string;
    jdRawText: string;
    jobLink?: string;
    attachedResumeId?: string;
  }) => void;
  isLoading: boolean;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    companyName: "",
    jobTitle: "",
    location: "",
    workType: "remote",
    employmentType: "full-time",
    jdRawText: "",
    jobLink: "",
  });
  const [selectedResumeId, setSelectedResumeId] = useState<string>("");
  const [showUploadModal, setShowUploadModal] = useState(false);

  // Fetch existing resumes for selection
  const { data: resumesRes } = useQuery({
    queryKey: ["resumes"],
    queryFn: () => api.get<{ resumes: IResume[] }>("/resumes"),
  });
  const resumes = resumesRes?.data?.resumes || [];

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (
      !form.companyName ||
      !form.jobTitle ||
      !form.location ||
      !form.jdRawText
    )
      return;
    onSubmit({
      ...form,
      jobLink: form.jobLink.trim() || undefined,
      attachedResumeId: selectedResumeId || undefined,
    });
  }

  return (
    <Modal
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title="Add New Job"
      titleSrOnly
      showClose={false}
      contentClassName="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto"
    >
      <div>
        <div className="p-6 border-b flex justify-between items-center bg-gray-50/50">
          <div>
            <p className="text-xl font-bold">Add New Job</p>
            <p className="text-sm text-muted-foreground mt-0.5">
              Integrate the job description and optionally attach a reference
              resume.
            </p>
          </div>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 cursor-pointer p-1.5 hover:bg-gray-100 rounded-lg transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="flex flex-col gap-1">
                <label className="text-xs font-semibold text-gray-600">
                  Company Name *
                </label>
                <input
                  required
                  placeholder="e.g. Stripe"
                  value={form.companyName}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, companyName: e.target.value }))
                  }
                  className="px-3.5 py-2 border rounded-lg text-sm bg-white outline-none focus:border-primary focus:ring-1 focus:ring-primary/20 transition-all placeholder-gray-300"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-xs font-semibold text-gray-600">
                  Job Title *
                </label>
                <input
                  required
                  placeholder="e.g. Senior Frontend Engineer"
                  value={form.jobTitle}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, jobTitle: e.target.value }))
                  }
                  className="px-3.5 py-2 border rounded-lg text-sm bg-white outline-none focus:border-primary focus:ring-1 focus:ring-primary/20 transition-all placeholder-gray-300"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="flex flex-col gap-1">
                <label className="text-xs font-semibold text-gray-600">
                  Location *
                </label>
                <input
                  required
                  placeholder="e.g. San Francisco, CA / Remote"
                  value={form.location}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, location: e.target.value }))
                  }
                  className="px-3.5 py-2 border rounded-lg text-sm bg-white outline-none focus:border-primary focus:ring-1 focus:ring-primary/20 transition-all placeholder-gray-300"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-xs font-semibold text-gray-600">
                  Job Link (optional)
                </label>
                <input
                  placeholder="https://careers.stripe.com/..."
                  value={form.jobLink}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, jobLink: e.target.value }))
                  }
                  className="px-3.5 py-2 border rounded-lg text-sm bg-white outline-none focus:border-primary focus:ring-1 focus:ring-primary/20 transition-all placeholder-gray-300"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="flex flex-col gap-1">
                <label className="text-xs font-semibold text-gray-600">
                  Work Type
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {["remote", "hybrid", "onsite"].map((wt) => {
                    const isSelected = form.workType === wt;
                    return (
                      <button
                        key={wt}
                        type="button"
                        onClick={() => setForm((f) => ({ ...f, workType: wt }))}
                        className={`py-2 border text-xs font-semibold rounded-lg capitalize cursor-pointer transition-all ${
                          isSelected
                            ? "border-primary bg-primary/5 text-primary shadow-sm shadow-primary/5 font-bold"
                            : "border-gray-200 bg-white hover:border-gray-300 text-gray-700"
                        }`}
                      >
                        {wt}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-xs font-semibold text-gray-600">
                  Employment Type
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {["full-time", "part-time", "contract", "internship"].map(
                    (et) => {
                      const isSelected = form.employmentType === et;
                      return (
                        <button
                          key={et}
                          type="button"
                          onClick={() =>
                            setForm((f) => ({ ...f, employmentType: et }))
                          }
                          className={`py-2 border text-xs font-semibold rounded-lg capitalize cursor-pointer transition-all ${
                            isSelected
                              ? "border-primary bg-primary/5 text-primary shadow-sm shadow-primary/5 font-bold"
                              : "border-gray-200 bg-white hover:border-gray-300 text-gray-700"
                          }`}
                        >
                          {et.replace("-", " ")}
                        </button>
                      );
                    },
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Resume Attachment Section */}
          <div className="border border-slate-200 rounded-xl p-4 bg-slate-50/50 space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-slate-700 uppercase tracking-wide">
                Attach Reference Resume
              </label>
              {selectedResumeId && (
                <button
                  type="button"
                  onClick={() => setSelectedResumeId("")}
                  className="text-xs text-red-500 hover:text-red-700 font-semibold cursor-pointer"
                >
                  Clear Selection
                </button>
              )}
            </div>

            {resumes.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {resumes.map((resume) => {
                  const isSelected = selectedResumeId === resume._id;
                  return (
                    <button
                      key={resume._id}
                      type="button"
                      onClick={() =>
                        setSelectedResumeId(isSelected ? "" : resume._id)
                      }
                      className={`flex items-center gap-2 px-3 py-2 border rounded-xl text-xs font-semibold cursor-pointer transition-all ${
                        isSelected
                          ? "border-primary bg-primary/5 text-primary ring-2 ring-primary/10"
                          : "border-gray-200 bg-white hover:border-gray-350 text-gray-750"
                      }`}
                    >
                      <FileText
                        className={`w-3.5 h-3.5 ${isSelected ? "text-primary" : "text-gray-400"}`}
                      />
                      <span>{resume.versionLabel || "Resume"}</span>
                      {isSelected ? (
                        <span
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedResumeId("");
                          }}
                          className="hover:bg-primary/15 p-0.5 rounded transition-colors ml-1 cursor-pointer flex items-center justify-center"
                          title="Deselect"
                        >
                          <X className="w-3 h-3 text-primary font-bold" />
                        </span>
                      ) : null}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => setShowUploadModal(true)}
                  className="flex items-center gap-1.5 px-3 py-2 border border-dashed border-gray-300 rounded-xl text-xs font-semibold hover:border-primary hover:text-primary transition-all bg-white hover:bg-slate-50 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 text-gray-400" />
                  <span>Upload New</span>
                </button>
              </div>
            ) : (
              <div className="flex items-center justify-between p-3 bg-white border border-gray-200 rounded-xl">
                <span className="text-xs text-muted-foreground">
                  No resumes available yet. Upload a master resume to get
                  started.
                </span>
                <button
                  type="button"
                  onClick={() => setShowUploadModal(true)}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-primary/10 text-primary hover:bg-primary/20 text-xs font-bold rounded-lg transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Upload PDF
                </button>
              </div>
            )}
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-xs font-semibold text-gray-600">
              Job Description *
            </label>
            <textarea
              required
              rows={8}
              value={form.jdRawText}
              onChange={(e) =>
                setForm((f) => ({ ...f, jdRawText: e.target.value }))
              }
              placeholder="Paste the full job description here..."
              className="w-full px-4 py-2.5 border rounded-lg text-sm bg-white outline-none focus:border-primary focus:ring-1 focus:ring-primary/20 transition-all resize-none animate-fade-in"
            />
          </div>

          <div className="flex justify-end gap-3 pt-2 border-t">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-semibold text-muted-foreground hover:text-foreground cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={
                isLoading ||
                !form.companyName.trim() ||
                !form.jobTitle.trim() ||
                !form.location.trim() ||
                !form.jdRawText.trim()
              }
              className="px-6 py-2.5 bg-primary text-white text-sm font-semibold rounded-lg hover:bg-primary/95 disabled:opacity-50 cursor-pointer shadow-sm shadow-primary/10"
            >
              {isLoading ? "Adding..." : "Add Job"}
            </button>
          </div>
        </form>
      </div>

      {/* Resume Upload Modal */}
      {showUploadModal && (
        <ResumeUploadModal
          onClose={() => setShowUploadModal(false)}
          onSuccess={(_pdfUrl) => {
            // Refresh resumes list after upload
            queryClient.invalidateQueries({ queryKey: ["resumes"] });
            setShowUploadModal(false);
          }}
        />
      )}
    </Modal>
  );
}
