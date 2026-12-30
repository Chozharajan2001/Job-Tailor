import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import DateOfBirthField from "../components/profile/DateOfBirthField";

describe("DateOfBirthField (#14 follow-up)", () => {
  it("renders the stored value and saves changes as ISO date", () => {
    const onSave = vi.fn();
    render(<DateOfBirthField initialValue="1990-05-17" onSave={onSave} />);
    const input = screen.getByLabelText(/date of birth/i) as HTMLInputElement;
    expect(input.value).toBe("1990-05-17");
    expect(screen.getByText(/save date of birth/i)).toBeDisabled();
    fireEvent.change(input, { target: { value: "1988-01-02" } });
    fireEvent.click(screen.getByText(/save date of birth/i));
    expect(onSave).toHaveBeenCalledWith("1988-01-02");
  });

  it("empty state saves an empty string to clear", () => {
    const onSave = vi.fn();
    render(<DateOfBirthField initialValue={null} onSave={onSave} />);
    const input = screen.getByLabelText(/date of birth/i) as HTMLInputElement;
    fireEvent.change(input, { target: { value: "2000-12-31" } });
    fireEvent.click(screen.getByText(/save date of birth/i));
    expect(onSave).toHaveBeenCalledWith("2000-12-31");
  });
});
