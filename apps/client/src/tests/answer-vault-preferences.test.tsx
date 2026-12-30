import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { AnswerVaultPreferencesView } from "../components/settings/AnswerVaultPreferences";
import type { AnswerEntry } from "../hooks/useAnswerVault";

const entries: AnswerEntry[] = [
  {
    id: "1",
    question: "Why do you want to join us?",
    answer: "Because of the mission.",
    scope: "global",
    scopeId: null,
    source: "user-typed",
    usageCount: 3,
    lastUsedAt: "2026-12-30T10:00:00.000Z",
    createdAt: "2026-12-30T09:00:00.000Z",
    updatedAt: "2026-12-30T09:00:00.000Z",
  },
  {
    id: "2",
    question: "Are you willing to relocate?",
    answer: "Yes.",
    scope: "company",
    scopeId: "acme corp",
    source: "user-typed",
    usageCount: 0,
    lastUsedAt: null,
    createdAt: "2026-12-30T09:00:00.000Z",
    updatedAt: "2026-12-30T09:00:00.000Z",
  },
];

function setup(
  overrides: Partial<Parameters<typeof AnswerVaultPreferencesView>[0]> = {},
) {
  const props = {
    entries,
    onAdd: vi.fn(),
    onUpdate: vi.fn(),
    onDelete: vi.fn(),
    onDeleteAll: vi.fn(),
    onExport: vi.fn(),
    ...overrides,
  };
  render(<AnswerVaultPreferencesView {...props} />);
  return props;
}

describe("AnswerVaultPreferencesView (#19)", () => {
  it("lists entries with scope and usage", () => {
    setup();
    expect(screen.getByText(/why do you want to join us/i)).toBeInTheDocument();
    expect(screen.getByText(/because of the mission/i)).toBeInTheDocument();
    expect(screen.getByText(/all jobs · used 3x/i)).toBeInTheDocument();
    expect(
      screen.getByText(/one company · acme corp · used 0x/i),
    ).toBeInTheDocument();
  });

  it("shows the empty state with no entries", () => {
    setup({ entries: [] });
    expect(screen.getByText(/no remembered answers yet/i)).toBeInTheDocument();
  });

  it("submits a new remembered answer from the form", () => {
    const props = setup({ entries: [] });
    fireEvent.change(screen.getByLabelText(/saved answer question/i), {
      target: { value: "Why us?" },
    });
    fireEvent.change(screen.getByLabelText(/saved answer text/i), {
      target: { value: "Great team." },
    });
    fireEvent.click(screen.getByText(/remember this answer/i));
    expect(props.onAdd).toHaveBeenCalledWith({
      question: "Why us?",
      answer: "Great team.",
      scope: "global",
    });
  });

  it("edit populates the form and updates instead of adding", () => {
    const props = setup();
    fireEvent.click(
      screen.getByLabelText(/edit answer: why do you want to join us/i),
    );
    fireEvent.change(screen.getByLabelText(/saved answer text/i), {
      target: { value: "Edited answer." },
    });
    fireEvent.click(screen.getByText(/save changes/i));
    expect(props.onUpdate).toHaveBeenCalledWith(
      "1",
      expect.objectContaining({ answer: "Edited answer." }),
    );
    expect(props.onAdd).not.toHaveBeenCalled();
  });

  it("delete fires for one entry; delete-all needs the inline confirm", () => {
    const props = setup();
    fireEvent.click(screen.getByLabelText(/delete answer: are you willing/i));
    expect(props.onDelete).toHaveBeenCalledWith("2");

    fireEvent.click(screen.getByText(/delete all answers/i));
    expect(props.onDeleteAll).not.toHaveBeenCalled();
    expect(
      screen.getByText(/delete all remembered answers/i),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByText(/yes, delete all/i));
    expect(props.onDeleteAll).toHaveBeenCalledTimes(1);
  });

  it("export button fires the callback", () => {
    const props = setup();
    fireEvent.click(screen.getByText(/export json/i));
    expect(props.onExport).toHaveBeenCalledTimes(1);
  });
});
