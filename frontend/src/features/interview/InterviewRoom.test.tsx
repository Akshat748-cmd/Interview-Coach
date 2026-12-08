import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, expect, test, vi } from "vitest";
import { api } from "../../api/client";
import type { Answer, Session } from "../../api/types";
import { InterviewRoom } from "./InterviewRoom";

const SESSION: Session = {
  id: "sess-1",
  status: "ready",
  job_title: "Backend Engineer",
  company: "Acme",
  parsed_jd: {
    role: "Backend Engineer",
    seniority: "mid",
    skills: ["Python", "Redis"],
    must_haves: ["Python"],
    nice_to_haves: ["Redis"],
    domain: null,
  },
  questions: [
    {
      id: "q-1",
      order: 1,
      type: "technical",
      skill: "Python",
      text: "Explain how async/await works in FastAPI.",
    },
    {
      id: "q-2",
      order: 2,
      type: "behavioural",
      skill: null,
      text: "Tell me about a tough production bug you fixed.",
    },
  ],
};

const DONE_ANSWER: Answer = {
  id: "ans-1",
  question_id: "q-1",
  status: "done",
  transcript: "FastAPI uses an asyncio event loop so I/O tasks yield instead of blocking.",
  verdict: "correct",
  score: 8,
  review: {
    verdict: "correct",
    score: 8,
    covered_points: ["Explained asyncio event loop", "Mentioned non-blocking I/O"],
    missing_points: [],
    better_answer: "A strong answer also notes avoiding sync calls inside async routes.",
    learn_more: ["Asyncio event loop", "Threadpool offloading in FastAPI"],
  },
  error: null,
};

afterEach(() => {
  vi.restoreAllMocks();
});

test("interview submit flow submits typed answer, polls review, and advances", async () => {
  vi.spyOn(api, "getSessionAnswers").mockResolvedValue([]);
  const submitSpy = vi.spyOn(api, "submitAnswer").mockResolvedValue({
    ...DONE_ANSWER,
    status: "processing",
    review: null,
  });
  const waitSpy = vi.spyOn(api, "waitForReview").mockResolvedValue(DONE_ANSWER);

  render(
    <MemoryRouter initialEntries={["/app/interview/sess-1"]}>
      <Routes>
        <Route path="/app/interview/:sessionId" element={<InterviewRoom initialSession={SESSION} />} />
      </Routes>
    </MemoryRouter>,
  );

  expect(screen.getByText("Explain how async/await works in FastAPI.")).toBeInTheDocument();

  const submitBtn = screen.getByRole("button", { name: /submit answer/i });
  expect(submitBtn).toBeDisabled();

  fireEvent.change(screen.getByLabelText(/your answer/i), {
    target: { value: DONE_ANSWER.transcript },
  });
  expect(submitBtn).toBeEnabled();

  fireEvent.click(submitBtn);

  await waitFor(() =>
    expect(submitSpy).toHaveBeenCalledWith({
      questionId: "q-1",
      transcript: DONE_ANSWER.transcript,
      audio: null,
      durationSec: null,
    }),
  );
  await waitFor(() => expect(waitSpy).toHaveBeenCalledWith("ans-1"));

  expect(await screen.findByText("Correct")).toBeInTheDocument();
  expect(screen.getByLabelText("Answer score 8 out of 10")).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: /next question/i }));
  expect(await screen.findByText("Tell me about a tough production bug you fixed.")).toBeInTheDocument();
  expect(screen.getByText("Question 2 of 2")).toBeInTheDocument();
});

test("interview submit surfaces failed evaluation error and retry button", async () => {
  vi.spyOn(api, "getSessionAnswers").mockResolvedValue([]);
  vi.spyOn(api, "submitAnswer").mockResolvedValue({
    ...DONE_ANSWER,
    status: "processing",
    review: null,
  });
  vi.spyOn(api, "waitForReview").mockResolvedValue({
    ...DONE_ANSWER,
    status: "failed",
    review: null,
    error: "Couldn't make out your answer. Please try again.",
  });

  render(
    <MemoryRouter initialEntries={["/app/interview/sess-1"]}>
      <Routes>
        <Route path="/app/interview/:sessionId" element={<InterviewRoom initialSession={SESSION} />} />
      </Routes>
    </MemoryRouter>,
  );

  fireEvent.change(screen.getByLabelText(/your answer/i), {
    target: { value: "Some draft answer" },
  });
  fireEvent.click(screen.getByRole("button", { name: /submit answer/i }));

  expect(await screen.findByRole("alert")).toHaveTextContent(/couldn't make out your answer/i);
  expect(screen.getByRole("button", { name: /retry upload/i })).toBeInTheDocument();
});
