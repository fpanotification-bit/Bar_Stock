import React from 'react';

/**
 * Delicate inline SVG rose-and-leaf flourish matching the Soft Spring
 * botanical stationery aesthetic (card footers, subtitles, section accents).
 */
export const RoseSprigFlourish: React.FC<{ className?: string }> = ({
  className = 'h-4 w-20',
}) => (
  <svg
    viewBox="0 0 120 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    {/* Left stem & leaves */}
    <path
      d="M8 14C22 14 34 12 46 12"
      stroke="#7E916D"
      strokeWidth="1.4"
      strokeLinecap="round"
    />
    <path
      d="M24 13C20 8 15 8 13 11C17 13 21 13 24 13Z"
      fill="#8FA27D"
    />
    <path
      d="M36 12C33 17 28 18 26 15C30 13 33 12 36 12Z"
      fill="#A2B490"
    />
    <path
      d="M44 12C40 7 35 7 34 10C37 12 41 12 44 12Z"
      fill="#7E916D"
    />

    {/* Right stem & leaves */}
    <path
      d="M112 14C98 14 86 12 74 12"
      stroke="#7E916D"
      strokeWidth="1.4"
      strokeLinecap="round"
    />
    <path
      d="M96 13C100 8 105 8 107 11C103 13 99 13 96 13Z"
      fill="#8FA27D"
    />
    <path
      d="M84 12C87 17 92 18 94 15C90 13 87 12 84 12Z"
      fill="#A2B490"
    />
    <path
      d="M76 12C80 7 85 7 86 10C83 12 79 12 76 12Z"
      fill="#7E916D"
    />

    {/* Center rose blossom */}
    <circle cx="60" cy="12" r="6.2" fill="#E8A2A1" />
    <circle cx="57" cy="10.5" r="3.2" fill="#D87D7D" />
    <circle cx="63" cy="11" r="3" fill="#DF8A89" />
    <circle cx="60" cy="13.5" r="3" fill="#C96A6B" />
    <path
      d="M57.5 11.5C59 10 61.5 10.2 62.2 12C62.8 13.5 60.5 14.8 59 13.8C58 13.2 58.2 11.8 59.8 11.8"
      stroke="#FCF8F0"
      strokeWidth="1.1"
      strokeLinecap="round"
    />
  </svg>
);

export const TinyRoseMark: React.FC<{ className?: string }> = ({
  className = 'h-4 w-4',
}) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <path d="M5 14C3 11 4 8 7 8C7 10 6 12 5 14Z" fill="#859573" />
    <path d="M19 14C21 11 20 8 17 8C17 10 18 12 19 14Z" fill="#859573" />
    <circle cx="12" cy="12" r="5.5" fill="#E59897" />
    <circle cx="10.5" cy="11" r="2.6" fill="#C86D6E" />
    <path
      d="M10 11.5C11 10 13.2 10.2 13.8 11.6C14.2 12.8 12.6 14 11.4 13.2"
      stroke="#FCF8F0"
      strokeWidth="1.1"
      strokeLinecap="round"
    />
  </svg>
);
