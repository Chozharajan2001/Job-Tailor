// Lifted verbatim from JobsPage (A7). Still a hand-rolled overlay; the shared
// Radix Modal replaces it in B6. Props carry the page state the body reads.
export function SaveSearchModal({
  name,
  onNameChange,
  query,
  location,
  workType,
  mutation,
  onClose,
}: {
  name: string;
  onNameChange: (value: string) => void;
  query: string;
  location: string;
  workType: string;
  mutation: {
    isPending: boolean;
    mutate: (variables: {
      name: string;
      query?: string;
      filters: { location?: string; workType?: string };
    }) => void;
  };
  onClose: () => void;
}) {
  return (
    <div
      className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl shadow-xl w-full max-w-sm overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-4 border-b flex justify-between items-center bg-gray-50">
          <h3 className="font-bold text-sm">Save Search Alert</h3>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 text-sm font-bold leading-none"
          >
            &times;
          </button>
        </div>
        <div className="p-5 space-y-4">
          <label className="block text-xs font-medium space-y-1">
            <span>Alert Name (e.g. "Senior React SF")</span>
            <input
              type="text"
              placeholder="My search alert..."
              value={name}
              onChange={(e) => onNameChange(e.target.value)}
              className="w-full px-3 py-2 border rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-primary"
            />
          </label>
          <div className="flex justify-end gap-2 pt-2 text-xs">
            <button
              onClick={onClose}
              className="px-3 py-1.5 border rounded-lg text-gray-600 hover:bg-gray-50 cursor-pointer bg-white"
            >
              Cancel
            </button>
            <button
              disabled={mutation.isPending || !name.trim()}
              onClick={() =>
                mutation.mutate({
                  name,
                  query,
                  filters: { location, workType },
                })
              }
              className="px-4 py-1.5 bg-primary text-white font-semibold rounded-lg hover:bg-primary/95 disabled:opacity-50 cursor-pointer"
            >
              Save Alert
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
