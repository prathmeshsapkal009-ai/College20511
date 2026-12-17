import React from "react";
export default function Bearing() {
  const e = (r, x = 0, f = "none", w = 1) => (
    <ellipse cx={x} rx={r * 0.74} ry={r} fill={f} strokeWidth={w} />
  );
  const ring = (r, t, x) => (
    <g transform={"translate(" + x + " 0)"}>
      {e(r, 0, "url(#metal)", 1.5)}
      {Array.from({ length: 9 }, (_, i) => (
        <path
          key={i}
          d={
            "M" +
            i * 4 +
            " " +
            -r +
            "a" +
            r * 0.74 +
            " " +
            r +
            " 0 0 1 0 " +
            2 * r
          }
          opacity=".45"
          strokeWidth=".7"
        />
      ))}
      {e(r, 34, "#d4e2f3", 1.6)}
      {e(r - 3, 34)}
      {e(t, 34, "url(#metal)", 1.4)}
      {e(t + 3, 34)}
      {e(t - 3, 32, "#eef5ff")}
    </g>
  );
  return (
    <svg className="bearing" viewBox="0 0 440 190" fill="none" stroke="#52779f">
      <defs>
        <linearGradient id="metal" x2="0" y2="1">
          <stop stopColor="#f9fdff" />
          <stop offset=".28" stopColor="#adc5df" />
          <stop offset=".55" stopColor="#eef6ff" />
          <stop offset="1" stopColor="#93afce" />
        </linearGradient>
        <radialGradient id="ball" cx=".3" cy=".25" r=".8">
          <stop stopColor="white" />
          <stop offset=".8" stopColor="#9cb5d5" />
          <stop offset="1" stopColor="#6284a9" />
        </radialGradient>
      </defs>
      <g opacity=".7" strokeWidth=".8">
        <path
          d="M0 148L430 35M130 174L130 28M95 35H315M134 159H395M355 23V175M370 31V157m-4-121 4-6 4 6m-8 115 4 6 4-6M15 82h87l48 42M54 176h55l52-46M270 58l40-38h94"
          strokeDasharray="5 3"
        />
        <text x="378" y="100" stroke="none" fill="#42668d" fontSize="11">
          Ø52
        </text>
        <text x="50" y="76" stroke="none" fill="#42668d" fontSize="11">
          15 mm
        </text>
      </g>
      <g transform="translate(213 98) rotate(-23)">
        {ring(94, 77, -19)}
        {Array.from({ length: 13 }, (_, i) => {
          let t = (i * 6.283) / 13;
          return (
            <circle
              key={i}
              cx={13 + 45 * Math.cos(t)}
              cy={61 * Math.sin(t)}
              r="14.3"
              fill="url(#ball)"
              strokeWidth="1.4"
            />
          );
        })}
        {ring(48, 31, -18)}
        <path
          d="M-102 0H135M15-118V118"
          strokeDasharray="12 3 2 3"
          strokeWidth=".8"
        />
      </g>
    </svg>
  );
}
