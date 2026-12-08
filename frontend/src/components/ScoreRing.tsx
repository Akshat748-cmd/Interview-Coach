import { motion } from "framer-motion";
import { usePrefersReducedMotion } from "../hooks/usePrefersReducedMotion";
import "./ScoreRing.css";

interface ScoreRingProps {
  value: number;
  max?: number;
  size?: number;
  strokeWidth?: number;
  color?: string;
  label?: string;
  showOutOf?: boolean;
}

export function ScoreRing({
  value,
  max = 10,
  size = 84,
  strokeWidth = 7,
  color = "var(--sky)",
  label,
  showOutOf = true,
}: ScoreRingProps) {
  const reduced = usePrefersReducedMotion();
  const pct = Math.min(1, Math.max(0, max > 0 ? value / max : 0));
  const r = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * r;
  const dashOffset = circumference * (1 - pct);
  const fontSize = size >= 120 ? "2.15rem" : size >= 80 ? "1.35rem" : "1.05rem";

  return (
    <div
      className="score-ring"
      style={{ width: size, height: size }}
      role="img"
      aria-label={label ?? `Score ${value} out of ${max}`}
    >
      <svg className="score-ring__svg" width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle
          className="score-ring__track"
          cx={size / 2}
          cy={size / 2}
          r={r}
          strokeWidth={strokeWidth}
        />
        <motion.circle
          className="score-ring__arc"
          cx={size / 2}
          cy={size / 2}
          r={r}
          strokeWidth={strokeWidth}
          stroke={color}
          strokeDasharray={circumference}
          initial={reduced ? { strokeDashoffset: dashOffset } : { strokeDashoffset: circumference }}
          animate={{ strokeDashoffset: dashOffset }}
          transition={reduced ? { duration: 0 } : { duration: 0.75, ease: [0.22, 1, 0.36, 1] }}
        />
      </svg>
      <div className="score-ring__center" aria-hidden="true">
        <span className="score-ring__value" style={{ fontSize }}>
          {value}
        </span>
        {showOutOf && <span className="score-ring__sub">/ {max}</span>}
      </div>
      <span className="sr-only">{`${value}/${max}`}</span>
    </div>
  );
}
