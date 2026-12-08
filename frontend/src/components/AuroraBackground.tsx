import { useEffect, useState } from "react";
import "./AuroraBackground.css";

export function AuroraBackground() {
  const [hidden, setHidden] = useState(() => (typeof document !== "undefined" ? document.hidden : false));

  useEffect(() => {
    const onVisibility = () => setHidden(document.hidden);
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  return (
    <div className={`morning-bg${hidden ? " morning-bg--paused" : ""}`} aria-hidden="true">
      <div className="morning-bg__blob morning-bg__blob--sky" />
      <div className="morning-bg__blob morning-bg__blob--peach" />
      <div className="morning-bg__blob morning-bg__blob--lilac" />
      <div className="morning-bg__grid" />
    </div>
  );
}
