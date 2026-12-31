import { useState } from "react";
import {
  Check,
  Clock,
  Mail,
  MailCheck,
  MessageSquareReply,
  Search,
  Send,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "react-hot-toast";
import { api } from "../services/api";
import { sanitizeUrl } from "../lib/sanitizeUrl";
import { useGoogleStatus } from "../hooks/useGoogle";
import {
  useApproveOutreach,
  useCloseOutreach,
  useComposeOutreach,
  useContacts,
  useCreateContact,
  useCreateFollowUp,
  useDeleteContact,
  useFindReferrals,
  useImportContacts,
  useJobOptions,
  useOutreachDetail,
  useOutreachList,
  usePollReplies,
  useSendFollowUp,
  useSendOutreach,
  type ReferralMatch,
  type ReferralOutreach,
} from "../hooks/useJobPilot";

const GMAIL_SCOPES = [
  "https://www.googleapis.com/auth/gmail.compose",
  "https://www.googleapis.com/auth/gmail.send",
  "https://www.googleapis.com/auth/gmail.readonly",
];

function errText(err: unknown, fallback: string): string {
  return (err as { message?: string })?.message || fallback;
}

const STATUS_LABELS: Record<ReferralOutreach["status"], string> = {
  draft: "Draft — needs your approval",
  approved: "Approved — ready to send",
  sent: "Sent",
  replied_positive: "Replied positively",
  replied_negative: "Replied negatively",
  replied_question: "Replied with a question",
  follow_up_due: "Follow-up drafted",
  follow_up_sent: "Follow-up sent",
  closed: "Closed",
};

export default function JobPilotPage() {
  const googleStatus = useGoogleStatus();
  const gmailConnected = GMAIL_SCOPES.every((s) =>
    (googleStatus.data?.data.scopes ?? []).includes(s),
  );
  const googleConfigured = googleStatus.data?.data.configured ?? false;

  const contactsQuery = useContacts();
  const contacts = contactsQuery.data?.data ?? [];
  const createContact = useCreateContact();
  const importContacts = useImportContacts();
  const deleteContact = useDeleteContact();

  const [manual, setManual] = useState({
    firstName: "",
    lastName: "",
    email: "",
    linkedinUrl: "",
    company: "",
    title: "",
  });

  async function connectGmail() {
    try {
      const res = await api.get<{ url: string }>(
        "/google/connect?feature=gmail",
      );
      const safeUrl = sanitizeUrl(res.data.url, "");
      if (!safeUrl.startsWith("https://")) {
        toast.error(
          "Received an invalid Gmail connection URL from the server.",
        );
        return;
      }
      window.location.href = safeUrl;
    } catch (err) {
      toast.error(errText(err, "Could not start the Gmail connection."));
    }
  }

  async function importCsvFile(file: File) {
    try {
      const csv = await file.text();
      importContacts.mutate(csv, {
        onSuccess: (res) =>
          toast.success(
            `Imported ${res.data.created} contacts (${res.data.skippedDuplicates} duplicates skipped).`,
          ),
        onError: (err) => toast.error(errText(err, "CSV import failed.")),
      });
    } catch {
      toast.error("Could not read that CSV file.");
    }
  }

  const jobsQuery = useJobOptions();
  const jobs = jobsQuery.data?.data.jobs ?? [];
  const [selectedJobId, setSelectedJobId] = useState("");
  const findReferrals = useFindReferrals();
  const [matches, setMatches] = useState<ReferralMatch[]>([]);
  // Matches are bound to the job they were found for (AUD-22): changing
  // the selected job clears them so a pitch is never composed for the
  // new job against a contact matched for the old one.
  const [matchesForJobId, setMatchesForJobId] = useState<string | null>(null);

  const outreachQuery = useOutreachList();
  const outreachList = outreachQuery.data?.data ?? [];
  const compose = useComposeOutreach();
  const approve = useApproveOutreach();
  const send = useSendOutreach();
  const poll = usePollReplies();
  const createFollowUp = useCreateFollowUp();
  const sendFollowUp = useSendFollowUp();
  const closeOutreach = useCloseOutreach();
  const [selectedOutreachId, setSelectedOutreachId] = useState<string | null>(
    null,
  );
  const detailQuery = useOutreachDetail(selectedOutreachId);
  const detail = detailQuery.data?.data;
  const visibleMatches = matchesForJobId === selectedJobId ? matches : [];

  return (
    <div className="p-8 max-w-5xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">JobPilot</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Find people who can refer you, approve the pitch yourself, and track
          replies. Nothing is ever sent without your approval.
        </p>
      </div>

      {/* Gmail connection strip */}
      <div className="bg-white rounded-xl border p-5 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm">
          <Mail className="w-4 h-4" />
          {gmailConnected ? (
            <span>
              Gmail connected — outreach can be sent and replies tracked.
            </span>
          ) : googleConfigured ? (
            <span>
              Gmail is not connected yet. Outreach drafting works now;
              connecting Gmail enables sending and reply tracking.
            </span>
          ) : (
            <span>
              Google isn&apos;t configured on this server yet (see Settings).
            </span>
          )}
        </div>
        {googleConfigured && !gmailConnected && (
          <button
            type="button"
            onClick={connectGmail}
            className="px-4 py-2 bg-primary text-white text-sm font-semibold rounded-lg hover:bg-primary/90 cursor-pointer"
          >
            Connect Gmail
          </button>
        )}
      </div>

      {/* Contacts */}
      <section className="bg-white rounded-xl border p-5 shadow-sm space-y-3">
        <h2 className="font-semibold">Your referral contacts</h2>
        <form
          className="grid grid-cols-2 gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            createContact.mutate(
              {
                firstName: manual.firstName.trim(),
                ...(manual.lastName.trim()
                  ? { lastName: manual.lastName.trim() }
                  : {}),
                ...(manual.email.trim() ? { email: manual.email.trim() } : {}),
                ...(manual.linkedinUrl.trim()
                  ? { linkedinUrl: manual.linkedinUrl.trim() }
                  : {}),
                ...(manual.company.trim()
                  ? { company: manual.company.trim() }
                  : {}),
                ...(manual.title.trim() ? { title: manual.title.trim() } : {}),
              },
              {
                onSuccess: () => {
                  toast.success("Contact added.");
                  setManual({
                    firstName: "",
                    lastName: "",
                    email: "",
                    linkedinUrl: "",
                    company: "",
                    title: "",
                  });
                },
                onError: (err) =>
                  toast.error(errText(err, "Could not add contact.")),
              },
            );
          }}
        >
          <input
            aria-label="Contact first name"
            placeholder="First name *"
            value={manual.firstName}
            onChange={(e) =>
              setManual({ ...manual, firstName: e.target.value })
            }
            className="px-3 py-2 border rounded-lg text-sm"
          />
          <input
            aria-label="Contact last name"
            placeholder="Last name"
            value={manual.lastName}
            onChange={(e) => setManual({ ...manual, lastName: e.target.value })}
            className="px-3 py-2 border rounded-lg text-sm"
          />
          <input
            aria-label="Contact email"
            placeholder="Email"
            value={manual.email}
            onChange={(e) => setManual({ ...manual, email: e.target.value })}
            className="px-3 py-2 border rounded-lg text-sm"
          />
          <input
            aria-label="Contact LinkedIn URL"
            placeholder="LinkedIn profile URL"
            value={manual.linkedinUrl}
            onChange={(e) =>
              setManual({ ...manual, linkedinUrl: e.target.value })
            }
            className="px-3 py-2 border rounded-lg text-sm"
          />
          <input
            aria-label="Contact company"
            placeholder="Company"
            value={manual.company}
            onChange={(e) => setManual({ ...manual, company: e.target.value })}
            className="px-3 py-2 border rounded-lg text-sm"
          />
          <input
            aria-label="Contact title"
            placeholder="Title"
            value={manual.title}
            onChange={(e) => setManual({ ...manual, title: e.target.value })}
            className="px-3 py-2 border rounded-lg text-sm"
          />
          <button
            type="submit"
            disabled={!manual.firstName.trim() || createContact.isPending}
            className="col-span-2 sm:col-span-1 px-4 py-2 bg-primary text-white text-sm font-semibold rounded-lg hover:bg-primary/90 disabled:opacity-50 cursor-pointer w-fit"
          >
            Add contact
          </button>
        </form>

        <div className="flex items-center gap-2 text-sm">
          <label className="px-3 py-1.5 border rounded-lg hover:bg-gray-50 cursor-pointer">
            Import LinkedIn connections CSV
            <input
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              aria-label="Import LinkedIn connections CSV"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void importCsvFile(file);
                e.target.value = "";
              }}
            />
          </label>
          <span className="text-xs text-muted-foreground">
            From LinkedIn: Data → Get a copy of your data → Connections.
          </span>
        </div>

        {contacts.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No contacts yet — add one above or import your LinkedIn connections.
          </p>
        ) : (
          <ul className="space-y-2">
            {contacts.map((c) => (
              <li
                key={c.id}
                className="flex items-center justify-between gap-3 border rounded-lg p-3"
              >
                <div className="text-sm min-w-0">
                  <p className="font-medium">
                    {c.firstName} {c.lastName ?? ""}
                    {c.company ? (
                      <span className="text-muted-foreground font-normal">
                        {" "}
                        · {c.company}
                        {c.title ? ` — ${c.title}` : ""}
                      </span>
                    ) : null}
                  </p>
                  <p className="text-xs text-muted-foreground truncate">
                    {[c.email, c.linkedinUrl].filter(Boolean).join(" · ")}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label={`Delete contact ${c.firstName}`}
                  onClick={() =>
                    deleteContact.mutate(c.id, {
                      onSuccess: () => toast.success("Contact deleted."),
                      onError: (err) =>
                        toast.error(errText(err, "Could not delete contact.")),
                    })
                  }
                  className="p-1.5 rounded hover:bg-red-50 text-red-600 cursor-pointer shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Finder */}
      <section className="bg-white rounded-xl border p-5 shadow-sm space-y-3">
        <h2 className="font-semibold flex items-center gap-2">
          <Search className="w-4 h-4" /> Find referrals for a job
        </h2>
        <div className="flex flex-wrap gap-2">
          <select
            aria-label="Job for referral search"
            value={selectedJobId}
            onChange={(e) => {
              setSelectedJobId(e.target.value);
              setMatches([]);
              setMatchesForJobId(null);
            }}
            className="flex-1 min-w-56 px-3 py-2 border rounded-lg text-sm"
          >
            <option value="">Choose a job…</option>
            {jobs.map((j) => (
              <option key={j._id} value={j._id}>
                {j.jobTitle} — {j.companyName}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={!selectedJobId || findReferrals.isPending}
            onClick={() => {
              const jobId = selectedJobId;
              findReferrals.mutate(jobId, {
                onSuccess: (res) => {
                  setMatches(res.data);
                  setMatchesForJobId(jobId);
                },
                onError: (err) =>
                  toast.error(errText(err, "Referral search failed.")),
              });
            }}
            className="px-4 py-2 bg-primary text-white text-sm font-semibold rounded-lg hover:bg-primary/90 disabled:opacity-50 cursor-pointer"
          >
            Find people
          </button>
        </div>
        {visibleMatches.length > 0 && (
          <ul className="space-y-2">
            {visibleMatches.map((m) => (
              <li
                key={m.contact.id}
                className="border rounded-lg p-3 flex items-start justify-between gap-3"
              >
                <div className="text-sm">
                  <p className="font-medium">
                    {m.contact.firstName} {m.contact.lastName ?? ""}{" "}
                    <span className="text-muted-foreground font-normal">
                      · score {m.score}
                    </span>
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {m.reasons.join(" · ")}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={
                    compose.isPending || matchesForJobId !== selectedJobId
                  }
                  onClick={() =>
                    compose.mutate(
                      { jobId: selectedJobId, contactId: m.contact.id },
                      {
                        onSuccess: (res) => {
                          toast.success(
                            "Draft pitch composed — review and approve it below.",
                          );
                          setSelectedOutreachId(res.data.id);
                        },
                        onError: (err) =>
                          toast.error(
                            errText(err, "Could not compose the pitch."),
                          ),
                      },
                    )
                  }
                  className="px-3 py-1.5 bg-primary text-white text-sm font-semibold rounded-lg hover:bg-primary/90 disabled:opacity-50 cursor-pointer shrink-0"
                >
                  Compose pitch
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Outreach */}
      <section className="bg-white rounded-xl border p-5 shadow-sm space-y-3">
        <h2 className="font-semibold flex items-center gap-2">
          <MailCheck className="w-4 h-4" /> Outreach
        </h2>
        {outreachList.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No outreach yet. Find a referral above and compose a pitch.
          </p>
        ) : (
          <ul className="space-y-2">
            {outreachList.map((o) => (
              <li key={o.id} className="border rounded-lg p-3 space-y-2">
                <button
                  type="button"
                  onClick={() => setSelectedOutreachId(o.id)}
                  className="w-full text-left cursor-pointer"
                >
                  <p className="text-sm font-medium">{o.subject}</p>
                  <p className="text-xs text-muted-foreground">
                    {STATUS_LABELS[o.status]}
                    {o.openCount > 0 ? ` · opened ${o.openCount}x` : ""}
                    {o.clickCount > 0 ? ` · clicked ${o.clickCount}x` : ""}
                    {o.attachmentAttached ? " · resume attached" : ""}
                  </p>
                </button>
                <div className="flex flex-wrap gap-2">
                  {o.status === "draft" && (
                    <button
                      type="button"
                      disabled={approve.isPending}
                      onClick={() =>
                        approve.mutate(o.id, {
                          onSuccess: () =>
                            toast.success(
                              "Pitch approved — you can send it now.",
                            ),
                          onError: (err) =>
                            toast.error(errText(err, "Could not approve.")),
                        })
                      }
                      className="flex items-center gap-1 px-3 py-1.5 bg-primary text-white text-sm font-semibold rounded-lg hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                    >
                      <Check className="w-4 h-4" /> Approve pitch
                    </button>
                  )}
                  {o.status === "approved" && (
                    <button
                      type="button"
                      disabled={send.isPending}
                      onClick={() =>
                        send.mutate(o.id, {
                          onSuccess: () => toast.success("Outreach sent."),
                          onError: (err) =>
                            toast.error(
                              errText(err, "Could not send outreach."),
                            ),
                        })
                      }
                      className="flex items-center gap-1 px-3 py-1.5 bg-primary text-white text-sm font-semibold rounded-lg hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                    >
                      <Send className="w-4 h-4" /> Send
                    </button>
                  )}
                  {(o.status === "sent" ||
                    o.status === "follow_up_sent" ||
                    o.status === "replied_question") && (
                    <button
                      type="button"
                      disabled={poll.isPending}
                      onClick={() =>
                        poll.mutate(o.id, {
                          onSuccess: () =>
                            toast.success("Checked for replies."),
                          onError: (err) =>
                            toast.error(
                              errText(err, "Could not check replies."),
                            ),
                        })
                      }
                      className="flex items-center gap-1 px-3 py-1.5 border rounded-lg text-sm hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                    >
                      <MessageSquareReply className="w-4 h-4" /> Check replies
                    </button>
                  )}
                  {(o.status === "sent" ||
                    o.status === "follow_up_due" ||
                    o.status === "replied_question") && (
                    <button
                      type="button"
                      disabled={createFollowUp.isPending}
                      onClick={() =>
                        createFollowUp.mutate(o.id, {
                          onSuccess: () =>
                            toast.success(
                              "Follow-up drafted — review it below.",
                            ),
                          onError: (err) =>
                            toast.error(
                              errText(err, "Could not draft follow-up."),
                            ),
                        })
                      }
                      className="flex items-center gap-1 px-3 py-1.5 border rounded-lg text-sm hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                    >
                      <Clock className="w-4 h-4" /> Draft follow-up
                    </button>
                  )}
                  {o.status === "follow_up_due" && (
                    <button
                      type="button"
                      disabled={sendFollowUp.isPending}
                      onClick={() =>
                        sendFollowUp.mutate(o.id, {
                          onSuccess: () => toast.success("Follow-up sent."),
                          onError: (err) =>
                            toast.error(
                              errText(err, "Could not send follow-up."),
                            ),
                        })
                      }
                      className="flex items-center gap-1 px-3 py-1.5 bg-primary text-white text-sm font-semibold rounded-lg hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                    >
                      <Send className="w-4 h-4" /> Send follow-up
                    </button>
                  )}
                  {o.status !== "closed" && (
                    <button
                      type="button"
                      disabled={closeOutreach.isPending}
                      onClick={() =>
                        closeOutreach.mutate(o.id, {
                          onSuccess: () => toast.success("Outreach closed."),
                          onError: (err) =>
                            toast.error(
                              errText(err, "Could not close outreach."),
                            ),
                        })
                      }
                      className="flex items-center gap-1 px-3 py-1.5 border rounded-lg text-sm text-muted-foreground hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                    >
                      <X className="w-4 h-4" /> Close
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}

        {detail && (
          <div className="border-t pt-3 space-y-3">
            <h3 className="text-sm font-semibold">{detail.outreach.subject}</h3>
            <div className="text-sm whitespace-pre-wrap bg-gray-50 rounded-lg p-3">
              {detail.outreach.body}
            </div>
            {detail.outreach.autoAnswerBody && (
              <div className="space-y-1">
                <p className="text-xs font-semibold text-muted-foreground">
                  Draft answer to their reply (sends only via follow-up, after
                  your review):
                </p>
                <div className="text-sm whitespace-pre-wrap bg-blue-50 rounded-lg p-3">
                  {detail.outreach.autoAnswerBody}
                </div>
              </div>
            )}
            {detail.outreach.followUpBody && (
              <div className="space-y-1">
                <p className="text-xs font-semibold text-muted-foreground">
                  Follow-up draft:
                </p>
                <div className="text-sm whitespace-pre-wrap bg-gray-50 rounded-lg p-3">
                  {detail.outreach.followUpBody}
                </div>
              </div>
            )}
            {detail.messages.length > 0 && (
              <div className="space-y-1">
                <p className="text-xs font-semibold text-muted-foreground">
                  Thread:
                </p>
                {detail.messages.map((m, i) => (
                  <div
                    key={i}
                    className={`text-sm rounded-lg p-3 whitespace-pre-wrap ${m.direction === "out" ? "bg-gray-50" : "bg-green-50"}`}
                  >
                    <p className="text-xs text-muted-foreground mb-1">
                      {m.direction === "out" ? "You" : "Reply"}
                      {m.classification ? ` · ${m.classification}` : ""}
                    </p>
                    {m.body}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
