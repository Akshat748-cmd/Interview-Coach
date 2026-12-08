import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import type { Verdict } from "../api/types";
import { usePrefersReducedMotion } from "../hooks/usePrefersReducedMotion";
import "./Orb.css";

export type OrbState = "idle" | "listening" | "thinking" | "verdict";

interface OrbProps {
  state?: OrbState;
  level?: number;
  verdict?: Verdict | null;
  size?: "sm" | "md" | "lg" | "xl";
  className?: string;
}

export function Orb({
  state = "idle",
  level = 0,
  verdict = null,
  size = "lg",
  className = "",
}: OrbProps) {
  const reduced = usePrefersReducedMotion();
  const clampedLevel = Math.min(1, Math.max(0, level));
  const [verdictPulse, setVerdictPulse] = useState(false);

  // Tints toward the verdict colour for 1.2s when a review arrives
  useEffect(() => {
    if (state === "verdict" && verdict) {
      setVerdictPulse(true);
      const id = window.setTimeout(() => setVerdictPulse(false), 1200);
      return () => window.clearTimeout(id);
    }
    setVerdictPulse(false);
    return undefined;
  }, [state, verdict]);

  const classes = ["orb", `orb--${size}`, className].filter(Boolean).join(" ");
  const listeningScale = state === "listening" && !reduced ? 1 + clampedLevel * 0.14 : 1;

  return (
    <div className={classes} aria-hidden="true">
      <motion.div
        className="orb__shadow"
        animate={
          reduced
            ? { opacity: 0.75 }
            : state === "listening"
              ? { opacity: 0.7 + clampedLevel * 0.3, scale: 1 + clampedLevel * 0.12 }
              : { opacity: [0.65, 0.9, 0.65], scale: [0.96, 1.03, 0.96] }
        }
        transition={
          state === "listening"
            ? { duration: 0.08, ease: "easeOut" }
            : { duration: 5, repeat: Infinity, ease: "easeInOut" }
        }
      />

      <motion.div
        className="orb__shell"
        animate={
          reduced
            ? { scale: 1 }
            : state === "listening"
              ? { scale: listeningScale }
              : { scale: [1, 1.03, 1] }
        }
        transition={
          state === "listening"
            ? { type: "spring", stiffness: 280, damping: 20, mass: 0.45 }
            : { duration: 5, repeat: Infinity, ease: "easeInOut" }
        }
      >
        <motion.div
          className="orb__core"
          animate={
            reduced
              ? undefined
              : state === "thinking"
                ? { rotate: 360 }
                : state === "listening"
                  ? { scale: 1 + clampedLevel * 0.12 }
                  : { rotate: [0, 360] }
          }
          transition={
            state === "listening"
              ? { duration: 0.08 }
              : state === "thinking"
                ? { duration: 4.5, repeat: Infinity, ease: "linear" }
                : { duration: 24, repeat: Infinity, ease: "linear" }
          }
        />

        <motion.div
          className="orb__ripple"
          animate={
            reduced
              ? undefined
              : state === "listening"
                ? { scale: 1 + clampedLevel * 0.18, rotate: 360 }
                : { rotate: -360 }
          }
          transition={
            state === "listening"
              ? { scale: { duration: 0.08 }, rotate: { duration: 8, repeat: Infinity, ease: "linear" } }
              : { duration: 22, repeat: Infinity, ease: "linear" }
          }
        />

        {state === "verdict" && verdict && (
          <motion.div
            className={`orb__verdict-tint orb__verdict-tint--${verdict}`}
            initial={{ opacity: 0 }}
            animate={{ opacity: verdictPulse ? 0.85 : 0.35 }}
            transition={{ duration: reduced ? 0 : 0.35 }}
          />
        )}

        <div className="orb__specular" />
      </motion.div>
    </div>
  );
}
