import { Check, X } from "lucide-react";
import type { AnswerReview, Verdict } from "../api/types";
import { ScoreRing } from "./ScoreRing";
import { VerdictPill } from "./StatusPill";
import "./ReviewCard.css";

const VERDICT_COLOR: Record<Verdict, string> = {
  correct: "var(--correct)",
  partial: "var(--partial)",
  incorrect: "var(--incorrect)",
};

const VERDICT_NOTE: Record<Verdict, string> = {
  correct: "Strong coverage of the core rubric points.",
  partial: "Good start — tighten the missing points below.",
  incorrect: "Missed key rubric points. Review the better answer and try again.",
};

export function ReviewCard({
  review,
  transcript,
}: {
  review: AnswerReview;
  transcript: string | null;
}) {
  return (
    <section className={`review-card review-card--${review.verdict}`} aria-live="polite">
      <header className="review-card__head">
        <div className="review-card__verdict-group">
          <VerdictPill verdict={review.verdict} />
          <p className="review-card__summary">{VERDICT_NOTE[review.verdict]}</p>
        </div>
        <ScoreRing
          value={review.score}
          max={10}
          size={76}
          strokeWidth={6}
          color={VERDICT_COLOR[review.verdict]}
          label={`Answer score ${review.score} out of 10`}
        />
      </header>

      <div className="review-card__grid">
        {transcript && (
          <div>
            <h3 className="review-card__section-title">What you said</h3>
            <p className="review-card__transcript">{transcript}</p>
          </div>
        )}

        {review.covered_points.length > 0 && (
          <div>
            <h3 className="review-card__section-title">You covered</h3>
            <ul className="review-card__list">
              {review.covered_points.map((point, idx) => (
                <li key={`${idx}-${point}`}>
                  <Check
                    size={16}
                    strokeWidth={1.75}
                    className="review-card__icon review-card__icon--good"
                    aria-hidden="true"
                  />
                  <span>{point}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {review.missing_points.length > 0 && (
          <div>
            <h3 className="review-card__section-title">Missing</h3>
            <ul className="review-card__list">
              {review.missing_points.map((point, idx) => (
                <li key={`${idx}-${point}`}>
                  <X
                    size={16}
                    strokeWidth={1.75}
                    className="review-card__icon review-card__icon--bad"
                    aria-hidden="true"
                  />
                  <span>{point}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div>
          <h3 className="review-card__section-title">Better answer</h3>
          <p className="review-card__better">{review.better_answer}</p>
        </div>

        <div>
          <h3 className="review-card__section-title">Learn more</h3>
          <ul className="review-card__chips">
            {review.learn_more.map((topic, idx) => (
              <li key={`${idx}-${topic}`} className="review-card__chip" data-testid="learn-more-item">
                {topic}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
