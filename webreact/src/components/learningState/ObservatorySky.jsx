import "../../styles/observatory.css";

// Decorative sky only. Points in the chart never represent student metrics.
export function ObservatorySky() {
  return <svg className="observatory-sky" viewBox="0 0 440 180" fill="none" aria-hidden="true">
    <g stroke="currentColor" strokeWidth=".85">
      <circle cx="298" cy="90" r="77" />
      <circle cx="298" cy="90" r="92" strokeDasharray="1 6" />
      <circle cx="298" cy="90" r="126" />
      <ellipse cx="298" cy="90" rx="140" ry="24" transform="rotate(-26 298 90)" />
      <path d="M20 86 83 60 137 89 195 50 298 90 359 53 425 76" strokeDasharray="3 4" />
    </g>
    <g fill="#ffe29a">
      <circle cx="83" cy="60" r="3" /><circle cx="137" cy="89" r="2" />
      <circle cx="195" cy="50" r="4" /><circle cx="359" cy="53" r="3" /><circle cx="425" cy="76" r="2" />
      <path d="M298 60Q300 87 325 90Q300 92 298 120Q295 92 271 90Q295 87 298 60" />
      <circle className="observatory-planet" cx="375" cy="90" r="5" />
    </g>
  </svg>;
}
