import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { GlobalSearchFilters } from "../components/jobs/GlobalSearchFilters";

const baseProps = {
  globalSearchInput: "",
  onSearchInputChange: () => {},
  globalLocationInput: "",
  onLocationChange: () => {},
  globalWorkType: "all",
  onWorkTypeChange: () => {},
  globalEmploymentType: "all",
  onEmploymentTypeChange: () => {},
  globalSalaryMin: "",
  onSalaryMinChange: () => {},
  globalSortBy: "relevance",
  onSortByChange: () => {},
  globalHideGhosts: false,
  onHideGhostsChange: () => {},
  showSaveSearch: false,
  onSaveSearch: () => {},
  onSearch: () => {},
};

describe("GlobalSearchFilters extraction", () => {
  it("renders labeled filter controls", () => {
    render(<GlobalSearchFilters {...baseProps} />);
    expect(screen.getByLabelText(/keywords/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^location/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/work type/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/hide likely stale/i)).toBeInTheDocument();
  });

  it("submits the query and toggles ghost filter", () => {
    const onSearch = vi.fn();
    const onHide = vi.fn();
    render(
      <GlobalSearchFilters
        {...baseProps}
        onSearch={onSearch}
        onHideGhostsChange={onHide}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /^search$/i }));
    expect(onSearch).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByLabelText(/hide likely stale/i));
    expect(onHide).toHaveBeenCalledWith(true);
  });

  it("offers save-search only after a submitted query", () => {
    const { rerender } = render(
      <GlobalSearchFilters {...baseProps} showSaveSearch={false} />,
    );
    expect(
      screen.queryByRole("button", { name: /save search alert/i }),
    ).not.toBeInTheDocument();
    rerender(<GlobalSearchFilters {...baseProps} showSaveSearch={true} />);
    expect(
      screen.getByRole("button", { name: /save search alert/i }),
    ).toBeInTheDocument();
  });
});
