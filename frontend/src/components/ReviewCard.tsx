import type { AnswerReview, Verdict } from "../types";

const LABEL: Record<Verdict, string> = {
  correct: "Correct",
  partial: "Partially correct",
  incorrect: "Not correct",
};

export function ReviewCard({ review, transcript }: { review: AnswerReview; transcript: string | null }) {
  return (
    <section className={`review review--${review.verdict}`} aria-live="polite">
      <header className="review__head">
        <span className={`badge badge--${review.verdict}`}>{LABEL[review.verdict]}</span>
        <span className="review__score">{review.score}/10</span>
      </header>

      {transcript && (
        <div className="review__block">
          <h4>What you said</h4>
          <p className="review__transcript">{transcript}</p>
        </div>
      )}

      {review.covered_points.length > 0 && (
        <div className="review__block">
          <h4>You covered</h4>
          <ul className="list list--good">
            {review.covered_points.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </div>
      )}

      {review.missing_points.length > 0 && (
        <div className="review__block">
          <h4>Missing</h4>
          <ul className="list list--bad">
            {review.missing_points.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="review__block">
        <h4>Better answer</h4>
        <p>{review.better_answer}</p>
      </div>

      <div className="review__block review__learn">
        <h4>Learn more</h4>
        <ul className="list">
          {review.learn_more.map((t) => (
            <li key={t} data-testid="learn-more-item">
              {t}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
