import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, test, vi } from "vitest";
import { ApiError, api } from "../../api/client";
import { JDForm } from "./JDForm";

afterEach(() => {
  vi.restoreAllMocks();
});

test("uploading a JD file extracts text and populates the textarea", async () => {
  const extractedText =
    "Hiring a Python Backend Engineer with FastAPI PostgreSQL Redis Docker and AWS experience for APIs.";
  const spy = vi.spyOn(api, "extractJd").mockResolvedValue({
    text: extractedText,
    words: 15,
  });

  render(
    <MemoryRouter>
      <JDForm />
    </MemoryRouter>,
  );

  const input = screen.getByLabelText(/upload job description file/i) as HTMLInputElement;
  const file = new File([extractedText], "backend-jd.txt", { type: "text/plain" });
  fireEvent.change(input, { target: { files: [file] } });

  await waitFor(() => expect(spy).toHaveBeenCalledWith(file));
  expect(screen.getByLabelText(/^job description$/i)).toHaveValue(extractedText);
});

test("unreadable or scanned PDF displays the backend error inline", async () => {
  vi.spyOn(api, "extractJd").mockRejectedValue(
    new ApiError(422, "no_text_found", "This PDF has no selectable text. Paste the JD instead."),
  );

  render(
    <MemoryRouter>
      <JDForm />
    </MemoryRouter>,
  );

  const input = screen.getByLabelText(/upload job description file/i) as HTMLInputElement;
  const file = new File(["%PDF-1.4"], "scan.pdf", { type: "application/pdf" });
  fireEvent.change(input, { target: { files: [file] } });

  expect(await screen.findByRole("alert")).toHaveTextContent(/no selectable text/i);
});
