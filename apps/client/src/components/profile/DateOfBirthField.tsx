import { useState } from "react";

/**
 * Optional date-of-birth field (#14 follow-up, owner decision
 * 2026-12-30: DOB is fillable/learnable by the copilot, unlike other
 * sensitive fields). Stored on the master profile as YYYY-MM-DD; used
 * ONLY to fill DOB form fields — never rendered on resumes. Extracted
 * from the baselined ProfilePage monolith per repo rules.
 */
export default function DateOfBirthField({
  initialValue,
  onSave,
  saving = false,
}: {
  initialValue?: string | null;
  onSave: (dateOfBirth: string) => void;
  saving?: boolean;
}) {
  const initial = (initialValue ?? "").slice(0, 10);
  const [value, setValue] = useState(initial);
  const dirty = value !== initial;

  return (
    <div className="flex flex-wrap items-end gap-2">
      <div>
        <label
          htmlFor="profile-dateOfBirth"
          className="block text-xs font-medium text-muted-foreground mb-1"
        >
          Date of birth (optional — for extension autofill only)
        </label>
        <input
          id="profile-dateOfBirth"
          type="date"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          className="px-3 py-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-primary/10 focus:border-primary outline-none text-sm"
        />
      </div>
      <button
        type="button"
        disabled={!dirty || saving}
        onClick={() => onSave(value)}
        className="px-3 py-2 bg-primary text-white text-sm font-semibold rounded-lg hover:bg-primary/90 disabled:opacity-50 cursor-pointer"
      >
        {saving ? "Saving…" : "Save date of birth"}
      </button>
      <p className="text-xs text-muted-foreground w-full">
        Used by the JobTailor extension to fill date-of-birth fields for you.
        Never shown on your resumes.
      </p>
    </div>
  );
}
