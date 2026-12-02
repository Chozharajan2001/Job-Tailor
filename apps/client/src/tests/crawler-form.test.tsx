import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { CrawlerForm } from "../components/jobs/CrawlerForm";

describe("CrawlerForm extraction", () => {
  it("renders the URL form with a named input", () => {
    render(
      <CrawlerForm
        ingestUrlInput=""
        onIngestUrlChange={() => {}}
        pending={false}
        onSubmit={() => {}}
      />,
    );
    expect(screen.getByText(/index job via url/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/job page url/i)).toBeInTheDocument();
  });

  it("submits the URL and disables while pending", () => {
    const onSubmit = vi.fn();
    const onChange = vi.fn();
    const { rerender } = render(
      <CrawlerForm
        ingestUrlInput="https://lever.co/acme/123"
        onIngestUrlChange={onChange}
        pending={false}
        onSubmit={onSubmit}
      />,
    );
    fireEvent.change(screen.getByLabelText(/job page url/i), {
      target: { value: "https://lever.co/acme/456" },
    });
    expect(onChange).toHaveBeenCalledWith("https://lever.co/acme/456");
    fireEvent.click(screen.getByRole("button", { name: /index job url/i }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    rerender(
      <CrawlerForm
        ingestUrlInput="https://lever.co/acme/123"
        onIngestUrlChange={onChange}
        pending={true}
        onSubmit={onSubmit}
      />,
    );
    expect(
      screen.getByRole("button", { name: /crawling & parsing/i }),
    ).toBeDisabled();
  });

  it("disables submit on empty input", () => {
    render(
      <CrawlerForm
        ingestUrlInput="   "
        onIngestUrlChange={() => {}}
        pending={false}
        onSubmit={() => {}}
      />,
    );
    expect(
      screen.getByRole("button", { name: /index job url/i }),
    ).toBeDisabled();
  });
});
