import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import {
  Award,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  DatabaseZap,
  FileSearch,
  FileText,
  HelpCircle,
  Languages,
  Lock,
  MessageSquareText,
  Mic,
  ShieldCheck,
  Trash2,
  UserCheck,
  Volume2,
} from "lucide-react";
import heroVisual from "../assets/hero-visual.jpg";
import type { AnswerReview, Verdict } from "../api/types";
import { Glass } from "../components/Glass";
import { Orb } from "../components/Orb";
import { ReviewCard } from "../components/ReviewCard";
import { ScoreRing } from "../components/ScoreRing";
import { usePrefersReducedMotion } from "../hooks/usePrefersReducedMotion";
import "./LandingPage.css";

function HeroVisualStage() {
  const reduced = usePrefersReducedMotion();

  return (
    <motion.div
      id="hero-demo"
      initial={reduced ? false : { opacity: 0, y: 18, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
    >
      <Glass variant="panel" className="hero-stage" aria-label="Voice AI interview preview">
        <motion.div
          className="hero-stage__frame"
          animate={reduced ? undefined : { y: [0, -6, 0] }}
          transition={{ duration: 6, repeat: Infinity, ease: "easeInOut" }}
        >
          <img
            src={heroVisual}
            alt="Translucent frosted glass sphere surrounded by acoustic rings"
            className="hero-stage__img"
          />
          <div className="hero-stage__glow" aria-hidden="true" />
        </motion.div>

        <motion.div
          className="hero-float hero-float--top"
          animate={reduced ? undefined : { y: [0, -5, 0] }}
          transition={{ duration: 4.5, repeat: Infinity, ease: "easeInOut" }}
        >
          <div className="hero-wave" aria-hidden="true">
            {[7, 14, 18, 10, 16, 12, 8].map((h, i) => (
              <motion.span
                key={i}
                className="hero-wave__bar"
                animate={reduced ? { height: h } : { height: [5, h, 6] }}
                transition={{ duration: 0.85, repeat: Infinity, delay: i * 0.08, ease: "easeInOut" }}
                style={{ height: h }}
              />
            ))}
          </div>
          <span>Voice AI · English &amp; Hinglish</span>
        </motion.div>

        <motion.div
          className="hero-float hero-float--bottom-left"
          animate={reduced ? undefined : { y: [0, 5, 0] }}
          transition={{ duration: 5.2, repeat: Infinity, ease: "easeInOut", delay: 0.4 }}
        >
          <CheckCircle2 size={16} strokeWidth={1.75} color="var(--correct)" aria-hidden="true" />
          <span>Instant 0–10 rubric feedback</span>
        </motion.div>

        <motion.div
          className="hero-float hero-float--bottom-right"
          animate={reduced ? undefined : { y: [0, -6, 0] }}
          transition={{ duration: 5.5, repeat: Infinity, ease: "easeInOut", delay: 0.8 }}
        >
          <ScoreRing value={84} max={100} size={48} strokeWidth={5} color="var(--sky)" showOutOf={false} />
          <div>
            <div style={{ fontSize: "13px", fontWeight: 700 }}>Readiness</div>
            <div className="muted" style={{ fontSize: "12px", fontWeight: 500 }}>
              7-day plan ready
            </div>
          </div>
        </motion.div>
      </Glass>
    </motion.div>
  );
}

const FEEDBACK_EXAMPLES: Record<Verdict, { transcript: string; review: AnswerReview }> = {
  correct: {
    transcript:
      "FastAPI uses ASGI and Pydantic v2 so request validation happens automatically and OpenAPI docs stay in sync. In our payments service I used Depends() for auth and DB sessions, and avoided blocking the event loop by pushing PDF generation to a background worker.",
    review: {
      verdict: "correct",
      score: 9,
      covered_points: [
        "Explained FastAPI's async ASGI foundation and Pydantic validation",
        "Shared a concrete production service using Depends()",
        "Identified event-loop blocking as a trade-off and how to handle it",
      ],
      missing_points: [],
      better_answer:
        "FastAPI pairs ASGI async I/O with Pydantic validation and automatic OpenAPI schemas. In our payments service we used Depends() for clean DB session and auth injection, and kept CPU-heavy PDF work off the event loop via background workers.",
      learn_more: ["FastAPI lifespan hooks", "Async connection pooling"],
    },
  },
  partial: {
    transcript:
      "FastAPI is a fast Python framework. In my project I used it for a REST API with Pydantic models and SQLAlchemy.",
    review: {
      verdict: "partial",
      score: 6,
      covered_points: [
        "Explained what FastAPI is and its Pydantic validation",
        "Gave a real project example with SQLAlchemy",
      ],
      missing_points: ["Did not discuss dependency injection or performance trade-offs"],
      better_answer:
        "Mention how you structured dependencies with Depends(), why async endpoints mattered for your I/O calls, and one trade-off such as avoiding blocking sync libraries inside async routes.",
      learn_more: ["FastAPI Depends()", "Async vs sync endpoints"],
    },
  },
  incorrect: {
    transcript: "I mostly used Flask earlier, so I haven't worked much with FastAPI yet.",
    review: {
      verdict: "incorrect",
      score: 2,
      covered_points: [],
      missing_points: [
        "Did not explain FastAPI's core features (async ASGI, Pydantic, OpenAPI)",
        "No concrete implementation or ramp-up plan shared",
      ],
      better_answer:
        "Even with limited direct experience, compare it honestly to Flask: FastAPI adds type-hinted Pydantic validation, native async support, and automatic OpenAPI docs, and explain how you'd migrate a small CRUD service in a weekend.",
      learn_more: ["FastAPI vs Flask basics", "Pydantic request models"],
    },
  },
};

const ROLE_DATA: Record<
  string,
  { excerpt: string; questions: Array<{ type: string; skill: string; text: string }> }
> = {
  "Backend engineer": {
    excerpt:
      "Hiring a Backend Engineer (2–4 yrs) to build REST APIs in Python and FastAPI, tune PostgreSQL queries, use Redis caching, and deploy on AWS with Docker.",
    questions: [
      {
        type: "Technical",
        skill: "PostgreSQL",
        text: "How do you diagnose a slow query in PostgreSQL and decide between adding an index or rewriting the join?",
      },
      {
        type: "Situational",
        skill: "Reliability",
        text: "A Redis outage hits during peak traffic and your lead is unreachable. How do you keep the API responsive?",
      },
      {
        type: "Behavioural",
        skill: "Ownership",
        text: "Tell me about a production bug you shipped or inherited and what you changed in your process afterwards.",
      },
    ],
  },
  "Data analyst": {
    excerpt:
      "Looking for a Data Analyst with strong SQL, Python/Excel cohort analysis, and stakeholder reporting experience for a B2C subscription product.",
    questions: [
      {
        type: "Technical",
        skill: "SQL",
        text: "Daily active users dropped 14% yesterday. Walk me through the SQL checks you run to isolate data lag vs. product drop.",
      },
      {
        type: "Behavioural",
        skill: "Communication",
        text: "Describe a time your numbers contradicted what a product manager expected. How did you present the finding?",
      },
      {
        type: "Experience gap",
        skill: "A/B testing",
        text: "This role runs frequent pricing experiments. What is your hands-on experience with sample size and significance?",
      },
    ],
  },
  "Sales executive": {
    excerpt:
      "Seeking a B2B Sales Executive (1–4 yrs) to manage inbound demos, qualify mid-market accounts, handle pricing objections, and close quarterly quotas.",
    questions: [
      {
        type: "Technical",
        skill: "Discovery",
        text: "A prospect asks for a 25% discount within the first ten minutes of a discovery call. How do you respond?",
      },
      {
        type: "Situational",
        skill: "Pipeline",
        text: "Your champion changes jobs three days before contract signature. What steps do you take to save the deal?",
      },
      {
        type: "Behavioural",
        skill: "Negotiation",
        text: "Tell me about a deal you walked away from or lost, and what it changed in how you qualify leads.",
      },
    ],
  },
  "Product manager": {
    excerpt:
      "Looking for an Associate/Mid Product Manager to own candidate onboarding funnel metrics, write PRDs, and partner with engineering and design.",
    questions: [
      {
        type: "Technical",
        skill: "Metrics",
        text: "Sign-ups rose 20% this month, but 7-day retention fell. Which cohorts and funnel steps do you inspect first?",
      },
      {
        type: "Situational",
        skill: "Trade-offs",
        text: "Engineering flags mid-sprint that a key integration will slip by two weeks. How do you adjust launch scope?",
      },
      {
        type: "Behavioural",
        skill: "Prioritisation",
        text: "Tell me about a feature request from a senior stakeholder that you pushed back on with user evidence.",
      },
    ],
  },
};

const FAQ_ITEMS = [
  {
    q: "Is it free?",
    a: "Yes. Creating an account, running 10-question mock interviews from your job descriptions, and reviewing your readiness reports are free right now with no credit card required.",
  },
  {
    q: "Which browsers work?",
    a: "Chrome and Microsoft Edge give you live voice captions while you record your spoken answers. In Safari or Firefox, you can still record audio or type your answer directly in the interview room.",
  },
  {
    q: "Can I answer in Hinglish?",
    a: "Yes. Speech recognition is tuned for en-IN phrasing so you can answer naturally in English or Hinglish, and you can always edit any misheard words in the transcript box before submitting.",
  },
  {
    q: "How is my answer scored?",
    a: "Each generated question is paired with a rubric of key points behind the scenes. Your answer is evaluated against that rubric on a 0–10 scale and marked Correct, Partially correct, or Not correct, along with what you covered and missed.",
  },
  {
    q: "Can I retry a question?",
    a: "Yes. Immediately after seeing your review card, click Try again to re-record or refine your answer. Your end-of-round readiness report always uses your latest reviewed score for each question.",
  },
  {
    q: "What happens to my recordings?",
    a: "Recordings are private to your account and never sold or shared without your consent. Optional voice playback storage can be toggled off at sign-up, and stored recordings auto-delete after 90 days.",
  },
];

const PREVIEW_PLAN_ITEMS = [
  "Day 1–2: Revise Redis cache-aside vs. write-through and re-record Q4.",
  "Day 3–4: Practise two STAR behavioural answers with concrete metrics.",
  "Day 5–6: Review Docker multi-stage builds and AWS health checks.",
  "Day 7: Run one full timed mock round on the same JD and compare scores.",
];

export function LandingPage() {
  const reduced = usePrefersReducedMotion();
  const [scrolled, setScrolled] = useState(false);
  const [feedbackTab, setFeedbackTab] = useState<Verdict>("partial");
  const [selectedRole, setSelectedRole] = useState("Backend engineer");
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [planChecked, setPlanChecked] = useState<Record<number, boolean>>({ 0: true });

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const currentExample = FEEDBACK_EXAMPLES[feedbackTab];
  const roleEntry = ROLE_DATA[selectedRole];
  const reveal = reduced
    ? {}
    : {
        initial: { opacity: 0, y: 18 },
        whileInView: { opacity: 1, y: 0 },
        viewport: { once: true, amount: 0.2 },
        transition: { duration: 0.42, ease: [0.22, 1, 0.36, 1] as const },
      };

  return (
    <div className="landing">
      {/* 1. Header */}
      <div className="landing-nav-wrap">
        <div className="landing__container">
          <Glass
            as="nav"
            variant="pill"
            className={`landing-nav${scrolled ? " landing-nav--scrolled" : ""}`}
            aria-label="Primary"
          >
            <Link to="/" className="brand-logo">
              <Orb size="sm" />
              <span>Interview Coach</span>
            </Link>

            <div className="landing-nav__links">
              <a href="#how-it-works">How it works</a>
              <a href="#feedback">Feedback</a>
              <a href="#why">Why it&apos;s different</a>
              <a href="#faq">FAQ</a>
            </div>

            <div className="landing-nav__actions">
              <Link to="/login" className="nav-login-link">
                Log in
              </Link>
              <Link to="/register" className="btn btn--primary btn--sm">
                Start practising
              </Link>
            </div>
          </Glass>
        </div>
      </div>

      <main className="landing__container">
        {/* 2. Hero */}
        <section className="hero">
          <motion.div
            initial={reduced ? false : { opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          >
            <h1 className="hero__title">Ace your next interview.</h1>
            <p className="hero__sub">
              Paste the job description you&apos;re applying to, answer out loud in English or
              Hinglish, and get honest feedback after every answer.
            </p>
            <div className="hero__ctas">
              <Link to="/register" className="btn btn--primary btn--lg">
                Start practising free
              </Link>
              <a href="#how-it-works" className="btn btn--lg">
                See how it works
              </a>
            </div>
            <p className="hero__trust">No credit card. Your recordings stay private.</p>
          </motion.div>

          <HeroVisualStage />
        </section>

        {/* 3. Why generic prep doesn't work */}
        <section className="landing-section--compact">
          <motion.div className="section-head" {...reveal}>
            <h2>Why generic prep doesn&apos;t work</h2>
          </motion.div>

          <div className="problems-grid">
            {[
              {
                icon: HelpCircle,
                title: "You don't know what this JD will ask.",
                body: "Random question lists miss the exact stack, seniority, and domain trade-offs written into the job you applied for.",
              },
              {
                icon: FileSearch,
                title: "Nobody tells you what was missing.",
                body: "Practising in your head feels fine until an interviewer probes the edge case or metric you forgot to mention.",
              },
              {
                icon: CalendarClock,
                title: "Mock interviews with people are hard to schedule.",
                body: "Coordinating peers or mentors takes days when your screening call is tomorrow morning.",
              },
            ].map(({ icon: Icon, title, body }, i) => (
              <motion.div
                key={title}
                initial={reduced ? false : { opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ duration: 0.38, delay: i * 0.08 }}
                whileHover={reduced ? undefined : { y: -4 }}
              >
                <Glass variant="card" interactive className="problem-card">
                  <span className="problem-card__icon">
                    <Icon size={20} strokeWidth={1.75} aria-hidden="true" />
                  </span>
                  <h3>{title}</h3>
                  <p>{body}</p>
                </Glass>
              </motion.div>
            ))}
          </div>
        </section>

        {/* 4. How it works */}
        <section id="how-it-works" className="landing-section">
          <motion.div className="section-head" {...reveal}>
            <h2>How it works</h2>
            <p>Four calm steps from job description to a 7-day plan you can act on tonight.</p>
          </motion.div>

          <div className="sequence-wrap">
            <motion.div
              className="sequence-line"
              aria-hidden="true"
              initial={reduced ? undefined : { scaleX: 0 }}
              whileInView={{ scaleX: 1 }}
              viewport={{ once: true, amount: 0.4 }}
              transition={{ duration: 0.75, ease: [0.22, 1, 0.36, 1] }}
            />
            <div className="sequence-grid">
              {[
                {
                  num: 1,
                  icon: FileText,
                  title: "Paste the job description",
                  body: "Drop in the JD and we extract the role, seniority, and required skills.",
                  snippet: (
                    <div className="seq-snippet">
                      <span>Python · FastAPI · Redis</span>
                      <span className="pill pill--sky">20+ words</span>
                    </div>
                  ),
                },
                {
                  num: 2,
                  icon: Volume2,
                  title: "Hear each question",
                  body: "Work through ~10 technical, behavioural, situational, and gap questions.",
                  snippet: (
                    <div className="seq-snippet">
                      <span>Question 1 of 10</span>
                      <span className="pill">Technical</span>
                    </div>
                  ),
                },
                {
                  num: 3,
                  icon: Mic,
                  title: "Answer out loud",
                  body: "Speak naturally in English or Hinglish, with an editable live transcript.",
                  snippet: (
                    <div className="seq-snippet">
                      <span>Recording · 0:42</span>
                      <Orb size="sm" />
                    </div>
                  ),
                },
                {
                  num: 4,
                  icon: Award,
                  title: "Get feedback and a readiness report",
                  body: "Review every answer immediately, then finish with a 0–100 score and plan.",
                  snippet: (
                    <div className="seq-snippet">
                      <span>Readiness score</span>
                      <ScoreRing value={72} max={100} size={46} strokeWidth={5} showOutOf={false} />
                    </div>
                  ),
                },
              ].map(({ num, icon: Icon, title, body, snippet }, i) => (
                <motion.div
                  key={num}
                  initial={reduced ? false : { opacity: 0, y: 18 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.2 }}
                  transition={{ duration: 0.4, delay: i * 0.09 }}
                  whileHover={reduced ? undefined : { y: -4 }}
                >
                  <Glass variant="card" interactive className="seq-card">
                    <div className="seq-card__top">
                      <span className="seq-card__num">{num}</span>
                      <Icon size={18} strokeWidth={1.75} className="seq-card__icon" aria-hidden="true" />
                    </div>
                    <h3>{title}</h3>
                    <p>{body}</p>
                    {snippet}
                  </Glass>
                </motion.div>
              ))}
            </div>
          </div>
        </section>

        {/* 5. Feedback, up close */}
        <section id="feedback" className="landing-section">
          <motion.div className="section-head" {...reveal}>
            <h2>Feedback, up close</h2>
            <p>
              Every answer gets a clear verdict, rubric breakdown, stronger model phrasing, and
              what to study next. Switch verdicts to compare.
            </p>
          </motion.div>

          <div className="feedback-tabs" role="tablist" aria-label="Feedback verdict examples">
            {(
              [
                ["correct", "Correct"],
                ["partial", "Partially correct"],
                ["incorrect", "Not correct"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={feedbackTab === key}
                className={`feedback-tab${feedbackTab === key ? " feedback-tab--active" : ""}`}
                onClick={() => setFeedbackTab(key)}
              >
                {feedbackTab === key && (
                  <motion.span
                    layoutId="feedback-tab-pill"
                    className="feedback-tab__bg"
                    transition={{ type: "spring", stiffness: 360, damping: 30 }}
                  />
                )}
                <span className="feedback-tab__label">{label}</span>
              </button>
            ))}
          </div>

          <div className="feedback-stage">
            <AnimatePresence mode="wait">
              <motion.div
                key={feedbackTab}
                initial={reduced ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduced ? undefined : { opacity: 0, y: -6 }}
                transition={{ duration: 0.22 }}
              >
                <ReviewCard
                  review={currentExample.review}
                  transcript={currentExample.transcript}
                />
              </motion.div>
            </AnimatePresence>

            <div className="annotation-list">
              <div className="annotation-item">
                <h3>Verdict &amp; 0–10 score</h3>
                <p>Honest calibration: Correct (7–10), Partially correct (4–6), or Not correct (0–3).</p>
              </div>
              <div className="annotation-item">
                <h3>What you covered</h3>
                <p>Confirms the rubric points your spoken answer actually hit.</p>
              </div>
              <div className="annotation-item">
                <h3>What you missed</h3>
                <p>Pinpoints the missing trade-offs, metrics, or edge cases so you know why points dropped.</p>
              </div>
              <div className="annotation-item">
                <h3>Better answer</h3>
                <p>Shows concise, interview-ready phrasing you can adapt in your own words.</p>
              </div>
              <div className="annotation-item">
                <h3>Learn next</h3>
                <p>Focused revision chips to review before hitting Try again on the same question.</p>
              </div>
            </div>
          </div>
        </section>

        {/* 6. Questions from your JD */}
        <section className="landing-section">
          <motion.div className="section-head" {...reveal}>
            <h2>Questions from your JD</h2>
            <p>Choose a role to preview the JD excerpt and sample questions generated from it.</p>
          </motion.div>

          <div className="role-pills" role="tablist" aria-label="Target roles">
            {Object.keys(ROLE_DATA).map((role) => {
              const active = selectedRole === role;
              return (
                <button
                  key={role}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={`role-pill${active ? " role-pill--active" : ""}`}
                  onClick={() => setSelectedRole(role)}
                >
                  {active && (
                    <motion.span
                      layoutId="role-pill-bg"
                      className="role-pill__bg"
                      transition={{ type: "spring", stiffness: 360, damping: 30 }}
                    />
                  )}
                  <span className="role-pill__label">{role}</span>
                </button>
              );
            })}
          </div>

          <AnimatePresence mode="wait">
            <motion.div
              key={selectedRole}
              initial={reduced ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduced ? undefined : { opacity: 0, y: -6 }}
              transition={{ duration: 0.2 }}
            >
              <Glass variant="card" className="jd-excerpt">
                <div className="jd-excerpt__label">Sample JD excerpt · {selectedRole}</div>
                <p className="jd-excerpt__text">{roleEntry.excerpt}</p>
              </Glass>

              <div className="role-q-grid">
                {roleEntry.questions.map((q) => (
                  <Glass key={q.text} variant="card" interactive className="role-q-card">
                    <span className="pill pill--sky" style={{ alignSelf: "flex-start" }}>
                      {q.type} · {q.skill}
                    </span>
                    <p>{q.text}</p>
                  </Glass>
                ))}
              </div>
            </motion.div>
          </AnimatePresence>
        </section>

        {/* 7. Your readiness report */}
        <section className="landing-section">
          <motion.div className="section-head" {...reveal}>
            <h2>Know exactly what to fix before the real interview.</h2>
            <p>
              At the end of your round, get a 0–100 readiness score, skill breakdown, and a focused
              7-day practice plan.
            </p>
          </motion.div>

          <motion.div {...reveal}>
            <Glass variant="panel" className="report-preview">
              <div>
                <div className="report-preview__ring-wrap">
                  <ScoreRing value={72} max={100} size={116} strokeWidth={9} color="var(--correct)" />
                  <div>
                    <h3 style={{ fontSize: "var(--text-28)" }}>Readiness score</h3>
                    <p className="muted" style={{ fontSize: "var(--text-15)" }}>
                      10 of 10 questions answered
                    </p>
                  </div>
                </div>

                <div className="mini-bars">
                  {[
                    { label: "FastAPI & REST APIs", score: "8.5 / 10", width: "85%", cls: "good" },
                    { label: "PostgreSQL indexing", score: "7.5 / 10", width: "75%", cls: "good" },
                    { label: "Redis cache invalidation", score: "4.0 / 10", width: "40%", cls: "weak" },
                  ].map((bar, idx) => (
                    <div key={bar.label}>
                      <div className="mini-bar__top">
                        <span>{bar.label}</span>
                        <span className="muted">{bar.score}</span>
                      </div>
                      <div className="mini-bar__track">
                        <motion.div
                          className={`mini-bar__fill--${bar.cls}`}
                          style={{ width: bar.width }}
                          initial={reduced ? undefined : { scaleX: 0 }}
                          whileInView={{ scaleX: 1 }}
                          viewport={{ once: true, amount: 0.4 }}
                          transition={{ duration: 0.65, delay: idx * 0.1, ease: [0.22, 1, 0.36, 1] }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <h3 style={{ fontSize: "var(--text-20)", marginBottom: 12 }}>7-day practice plan</h3>
                <ul className="preview-plan">
                  {PREVIEW_PLAN_ITEMS.map((text, idx) => {
                    const done = Boolean(planChecked[idx]);
                    return (
                      <li key={text}>
                        <button
                          type="button"
                          className={`preview-plan__item${done ? " preview-plan__item--done" : ""}`}
                          onClick={() =>
                            setPlanChecked((prev) => ({ ...prev, [idx]: !prev[idx] }))
                          }
                        >
                          <CheckCircle2
                            size={18}
                            strokeWidth={1.75}
                            color={done ? "var(--correct)" : "var(--sky)"}
                            aria-hidden="true"
                            style={{ flexShrink: 0, marginTop: 2 }}
                          />
                          <span>{text}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </Glass>
          </motion.div>
        </section>

        {/* 8. Why it's different */}
        <section id="why" className="landing-section">
          <motion.div className="section-head" {...reveal}>
            <h2>Why it&apos;s different</h2>
          </motion.div>

          <div className="bento-grid">
            <motion.div className="bento-wrap bento-tile--large" whileHover={reduced ? undefined : { y: -4 }}>
              <Glass variant="panel" interactive className="bento-tile bento-tile--accent">
                <FileText size={22} strokeWidth={1.75} color="var(--sky)" aria-hidden="true" />
                <h3>Built from your JD, not a question bank</h3>
                <p>
                  Every session parses the exact skills, seniority, and gaps in the job description
                  you paste, mixing technical, behavioural, situational, and experience-gap prompts.
                </p>
              </Glass>
            </motion.div>

            <motion.div className="bento-wrap bento-tile--medium" whileHover={reduced ? undefined : { y: -4 }}>
              <Glass variant="panel" interactive className="bento-tile">
                <Languages size={22} strokeWidth={1.75} color="var(--sky)" aria-hidden="true" />
                <h3>Speak in English or Hinglish</h3>
                <p>
                  Practise out loud the way you naturally think and explain trade-offs, with an
                  editable live transcript before submission.
                </p>
              </Glass>
            </motion.div>

            <motion.div className="bento-wrap bento-tile--half" whileHover={reduced ? undefined : { y: -4 }}>
              <Glass variant="panel" interactive className="bento-tile">
                <MessageSquareText size={22} strokeWidth={1.75} color="var(--sky)" aria-hidden="true" />
                <h3>Feedback after every answer, not just at the end</h3>
                <p>
                  See what you covered and missed right after each question so you can adjust and
                  retry immediately instead of repeating the same mistake for ten questions.
                </p>
              </Glass>
            </motion.div>

            <motion.div className="bento-wrap bento-tile--half" whileHover={reduced ? undefined : { y: -4 }}>
              <Glass variant="panel" interactive className="bento-tile">
                <ShieldCheck size={22} strokeWidth={1.75} color="var(--sky)" aria-hidden="true" />
                <h3>Private by default: recordings auto-delete after 90 days</h3>
                <p>
                  Toggle voice recording storage off at sign-up if you prefer transcripts only, and
                  keep every session private to your account.
                </p>
              </Glass>
            </motion.div>
          </div>
        </section>

        {/* 9. Privacy and trust strip */}
        <section className="landing-section--compact">
          <motion.div {...reveal}>
            <Glass variant="panel">
              <div className="trust-strip">
                <div className="trust-item">
                  <span className="trust-item__icon">
                    <Lock size={18} strokeWidth={1.75} aria-hidden="true" />
                  </span>
                  <div>
                    <h3>Encrypted in transit</h3>
                    <p>TLS transport and hashed refresh sessions.</p>
                  </div>
                </div>

                <div className="trust-item">
                  <span className="trust-item__icon">
                    <Trash2 size={18} strokeWidth={1.75} aria-hidden="true" />
                  </span>
                  <div>
                    <h3>Delete anytime</h3>
                    <p>Auto-deletes audio after 90 days or on request.</p>
                  </div>
                </div>

                <div className="trust-item">
                  <span className="trust-item__icon">
                    <DatabaseZap size={18} strokeWidth={1.75} aria-hidden="true" />
                  </span>
                  <div>
                    <h3>Data never sold</h3>
                    <p>Your practice answers are never brokered.</p>
                  </div>
                </div>

                <div className="trust-item">
                  <span className="trust-item__icon">
                    <UserCheck size={18} strokeWidth={1.75} aria-hidden="true" />
                  </span>
                  <div>
                    <h3>Consent first</h3>
                    <p>No recordings shared without your consent.</p>
                  </div>
                </div>
              </div>
            </Glass>
          </motion.div>
        </section>

        {/* 10. FAQ */}
        <section id="faq" className="landing-section">
          <motion.div className="section-head" {...reveal}>
            <h2>Frequently asked questions</h2>
          </motion.div>

          <div className="faq-list">
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={item.q} className="faq-item">
                  <button
                    type="button"
                    className="faq-trigger"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                  >
                    <span>{item.q}</span>
                    <ChevronDown
                      size={18}
                      strokeWidth={1.75}
                      aria-hidden="true"
                      style={{
                        transform: isOpen ? "rotate(180deg)" : "rotate(0deg)",
                        transition: "transform 0.2s ease",
                        flexShrink: 0,
                      }}
                    />
                  </button>
                  <AnimatePresence initial={false}>
                    {isOpen && (
                      <motion.div
                        key="content"
                        initial={reduced ? false : { opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: "auto" }}
                        exit={reduced ? undefined : { opacity: 0, height: 0 }}
                        transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                        style={{ overflow: "hidden" }}
                      >
                        <div className="faq-panel">{item.a}</div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>
        </section>

        {/* 11. Final CTA */}
        <section className="landing-section--compact" style={{ paddingBottom: 56 }}>
          <motion.div {...reveal}>
            <Glass variant="panel" className="final-cta">
              <Orb size="lg" />
              <h2>Your next interview, rehearsed tonight.</h2>
              <p>Paste the job description and finish your first 10-question round in 15 minutes.</p>
              <Link to="/register" className="btn btn--primary btn--lg">
                Start practising free
              </Link>
            </Glass>
          </motion.div>
        </section>
      </main>

      {/* 12. Footer */}
      <footer className="landing-footer">
        <div className="landing__container">
          <div className="footer-grid">
            <div>
              <Link to="/" className="brand-logo" style={{ marginBottom: 10 }}>
                <Orb size="sm" />
                <span>Interview Coach</span>
              </Link>
              <p className="muted" style={{ fontSize: "var(--text-15)" }}>
                JD-tailored mock interviews with honest, rubric-based feedback for Indian job
                seekers.
              </p>
            </div>

            <div className="footer-col">
              <h3>Product</h3>
              <ul>
                <li>
                  <a href="#how-it-works">How it works</a>
                </li>
                <li>
                  <a href="#feedback">Feedback</a>
                </li>
                <li>
                  <a href="#faq">FAQ</a>
                </li>
              </ul>
            </div>

            <div className="footer-col">
              <h3>Company</h3>
              <ul>
                <li>
                  <a href="#why">About</a>
                </li>
                <li>
                  <a href="mailto:support@interviewcoach.in">Contact</a>
                </li>
              </ul>
            </div>

            <div className="footer-col">
              <h3>Legal</h3>
              <ul>
                <li>
                  <Link to="/terms">Terms</Link>
                </li>
                <li>
                  <Link to="/privacy">Privacy</Link>
                </li>
              </ul>
            </div>
          </div>

          <div className="footer-bottom">
            © {new Date().getFullYear()} Interview Coach. Built for focused interview preparation.
          </div>
        </div>
      </footer>
    </div>
  );
}
