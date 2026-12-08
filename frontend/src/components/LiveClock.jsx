import React, { useEffect, useState } from "react";

export function LiveClock() {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  let hours = now.getHours();
  const minutes = String(now.getMinutes()).padStart(2, "0");
  const seconds = String(now.getSeconds()).padStart(2, "0");
  const ampm = hours >= 12 ? "PM" : "AM";
  hours = hours % 12 || 12;
  const clockStr = `${String(hours).padStart(2, "0")}:${minutes}:${seconds} ${ampm}`;
  const dateStr = now.toLocaleDateString(undefined, {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  return (
    <>
      <div className="clock-eyebrow">Live Workspace Time</div>
      <div className="current-date">{dateStr}</div>
      <div className="digital-clock">{clockStr}</div>
    </>
  );
}

export function ElapsedTimer({ punchInIso }) {
  const [elapsedText, setElapsedText] = useState("Calculating...");

  useEffect(() => {
    if (!punchInIso) return undefined;
    const punchInTime = new Date(punchInIso).getTime();
    if (isNaN(punchInTime)) return undefined;

    const update = () => {
      const diffMs = Math.max(0, Date.now() - punchInTime);
      const totalSecs = Math.floor(diffMs / 1000);
      const hrs = Math.floor(totalSecs / 3600);
      const mins = Math.floor((totalSecs % 3600) / 60);
      const secs = totalSecs % 60;
      setElapsedText(`${hrs}h ${String(mins).padStart(2, "0")}m ${String(secs).padStart(2, "0")}s`);
    };

    update();
    const id = setInterval(update, 1000);
    return () => clearInterval(id);
  }, [punchInIso]);

  return (
    <strong
      style={{
        color: "#38bdf8",
        fontFamily: "var(--font-mono)",
        fontSize: "1.05rem",
      }}
    >
      {elapsedText}
    </strong>
  );
}
