// T14: after every answer the review card shows the verdict, and "Not correct" shows Learn more.
import { render, screen } from "@testing-library/react";
import { ReviewCard } from "./ReviewCard";
import type { AnswerReview } from "../api/types";

const base: AnswerReview = {
  verdict: "incorrect",
  score: 2,
  covered_points: [],
  missing_points: ["Gives a concrete project example", "Talks about trade-offs"],
  better_answer: "A strong answer would cover: a project example; trade-offs.",
  learn_more: ["Practice: Gives a concrete project example", "STAR method"],
};

test("T14: incorrect answer shows 'Not correct' and at least 2 Learn more topics", () => {
  render(<ReviewCard review={base} transcript="no idea" />);
  expect(screen.getByText("Not correct")).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: /learn more/i })).toBeInTheDocument();
  expect(screen.getAllByTestId("learn-more-item").length).toBeGreaterThanOrEqual(2);
});

test("correct answer shows 'Correct' and the score", () => {
  render(
    <ReviewCard
      review={{ ...base, verdict: "correct", score: 9, missing_points: [], covered_points: ["x"] }}
      transcript="great answer"
    />,
  );
  expect(screen.getByText("Correct")).toBeInTheDocument();
  expect(screen.getByText("9/10")).toBeInTheDocument();
});

test("partial answer lists what was missing", () => {
  render(<ReviewCard review={{ ...base, verdict: "partial", score: 5 }} transcript="half" />);
  expect(screen.getByText("Partially correct")).toBeInTheDocument();
  expect(screen.getByText("Talks about trade-offs")).toBeInTheDocument();
});

test("shows what the candidate said", () => {
  render(<ReviewCard review={base} transcript="my spoken answer" />);
  expect(screen.getByText("my spoken answer")).toBeInTheDocument();
});
