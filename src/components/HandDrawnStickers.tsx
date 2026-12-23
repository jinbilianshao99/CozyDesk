import type { StickerStampId } from "../stores/journalStore";

interface StickerProps {
  className?: string;
}

/** Hand-drawn peach & sakura ribbon bow corner sticker. */
export function RibbonBowSticker({ className = "w-11 h-9" }: StickerProps) {
  return (
    <svg
      viewBox="0 0 64 52"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      {/* tails */}
      <path
        d="M28 28 C23 36, 17 42, 13 46 L21 44 L24 48 C27 42, 30 35, 31 29"
        fill="#F5D6D3"
        stroke="#5C4638"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M36 28 C41 36, 47 42, 51 46 L43 44 L40 48 C37 42, 34 35, 33 29"
        fill="#E8989A"
        stroke="#5C4638"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* left loop */}
      <path
        d="M29 24 C18 9, 4 12, 7 25 C9 34, 21 31, 29 26"
        fill="#E8989A"
        stroke="#5C4638"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* right loop */}
      <path
        d="M35 24 C46 9, 60 12, 57 25 C55 34, 43 31, 35 26"
        fill="#F5D6D3"
        stroke="#5C4638"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* inner creases */}
      <path
        d="M24 24 C19 20, 14 21, 13 24"
        stroke="#5C4638"
        strokeWidth="1.4"
        strokeLinecap="round"
        opacity="0.5"
      />
      <path
        d="M40 24 C45 20, 50 21, 51 24"
        stroke="#5C4638"
        strokeWidth="1.4"
        strokeLinecap="round"
        opacity="0.5"
      />
      {/* knot */}
      <ellipse
        cx="32"
        cy="25"
        rx="5.5"
        ry="5"
        fill="#F6D574"
        stroke="#5C4638"
        strokeWidth="2"
      />
      <circle cx="30.5" cy="23.5" r="1.2" fill="#FDF6E9" opacity="0.85" />
    </svg>
  );
}

/** Hand-drawn cream-yellow twinkling stars cluster sticker. */
export function TwinkleStarsSticker({ className = "w-11 h-10" }: StickerProps) {
  return (
    <svg
      viewBox="0 0 64 56"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      {/* big rounded star */}
      <path
        d="M29 10 L33.6 20.4 L44.9 21.8 L36.5 29.4 L38.8 40.6 L29 34.8 L19.2 40.6 L21.5 29.4 L13.1 21.8 L24.4 20.4 Z"
        fill="#F6D574"
        stroke="#D4A84E"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      {/* cute blush/sparkle dots inside */}
      <circle cx="25.5" cy="26.5" r="1.4" fill="#5C4638" opacity="0.72" />
      <circle cx="32.5" cy="26.5" r="1.4" fill="#5C4638" opacity="0.72" />
      <path
        d="M27.3 29.2 Q29 30.8 30.7 29.2"
        stroke="#5C4638"
        strokeWidth="1.2"
        strokeLinecap="round"
        opacity="0.65"
      />
      {/* mini peach star */}
      <path
        d="M49 9 L51 14 L56 16 L51 18 L49 23 L47 18 L42 16 L47 14 Z"
        fill="#E8989A"
        stroke="#D66D67"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
      {/* mini sky star */}
      <path
        d="M48 34 L49.4 37.6 L53 39 L49.4 40.4 L48 44 L46.6 40.4 L43 39 L46.6 37.6 Z"
        fill="#6A9AC4"
        opacity="0.82"
      />
      <circle cx="11" cy="14" r="2" fill="#F5D6D3" />
    </svg>
  );
}

/** Hand-drawn cozy pinecone & pine sprig corner sticker. */
export function PineconeSticker({ className = "w-11 h-11" }: StickerProps) {
  return (
    <svg
      viewBox="0 0 60 60"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      {/* sage pine needles */}
      <path
        d="M22 18 C13 14, 9 9, 7 6 M24 17 C19 10, 18 6, 18 4 M28 17 C33 10, 40 7, 45 7 M30 19 C38 16, 44 15, 49 16"
        stroke="#86B392"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      {/* little coral berries */}
      <circle cx="17" cy="18" r="2.8" fill="#D66D67" stroke="#5C4638" strokeWidth="1.2" />
      <circle cx="38" cy="19" r="2.4" fill="#E8989A" stroke="#5C4638" strokeWidth="1.2" />
      {/* pinecone body */}
      <path
        d="M27 19 C17 20, 13 31, 18 43 C21 49, 27 52, 30 52 C33 52, 39 49, 42 43 C47 31, 43 20, 33 19 Z"
        fill="#B68B6B"
        stroke="#5C4638"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      {/* overlapping scales */}
      <path
        d="M19 29 Q24 33 30 28 Q36 33 41 29"
        stroke="#FDF6E9"
        strokeWidth="1.5"
        strokeLinecap="round"
        opacity="0.7"
      />
      <path
        d="M17 36 Q24 41 30 35 Q36 41 43 36"
        stroke="#5C4638"
        strokeWidth="1.5"
        strokeLinecap="round"
        opacity="0.75"
      />
      <path
        d="M20 43 Q25 47 30 42 Q35 47 40 43"
        stroke="#FDF6E9"
        strokeWidth="1.5"
        strokeLinecap="round"
        opacity="0.65"
      />
      <path
        d="M23 23 Q30 27 37 23"
        stroke="#5C4638"
        strokeWidth="1.4"
        strokeLinecap="round"
        opacity="0.65"
      />
    </svg>
  );
}

/** Hand-drawn winter sky-blue snowflake corner sticker. */
export function SnowflakeSticker({ className = "w-10 h-10" }: StickerProps) {
  return (
    <svg
      viewBox="0 0 56 56"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <g
        stroke="#6A9AC4"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M28 7 V49" />
        <path d="M9.8 17.5 L46.2 38.5" />
        <path d="M46.2 17.5 L9.8 38.5" />
        {/* tiny branches */}
        <path d="M23 13 L28 18 L33 13" strokeWidth="1.8" />
        <path d="M23 43 L28 38 L33 43" strokeWidth="1.8" />
        <path d="M13 24 L19 23 L18 17" strokeWidth="1.8" />
        <path d="M38 39 L37 33 L43 32" strokeWidth="1.8" />
        <path d="M38 17 L37 23 L43 24" strokeWidth="1.8" />
        <path d="M13 32 L19 33 L18 39" strokeWidth="1.8" />
      </g>
      <circle cx="28" cy="28" r="4.5" fill="#FDF6E9" stroke="#6A9AC4" strokeWidth="2" />
      <circle cx="28" cy="28" r="2" fill="#F5D6D3" />
      <circle cx="28" cy="6" r="1.8" fill="#E8989A" />
      <circle cx="28" cy="50" r="1.8" fill="#E8989A" />
      <circle cx="8.5" cy="16.8" r="1.8" fill="#F6D574" />
      <circle cx="47.5" cy="39.2" r="1.8" fill="#F6D574" />
    </svg>
  );
}

export const CALENDAR_STAMPS: ReadonlyArray<{
  id: StickerStampId;
  label: string;
}> = [
  { id: "heart", label: "爱心" },
  { id: "star", label: "星星" },
  { id: "cake", label: "蛋糕" },
  { id: "snowflake", label: "雪花" },
  { id: "flower", label: "小花" },
];

/** Selectable hand-drawn SVG stamp icon for calendar check-ins. */
export function CalendarStampSvg({
  stamp,
  className = "w-4 h-4",
}: {
  stamp: StickerStampId;
  className?: string;
}) {
  switch (stamp) {
    case "heart":
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M12 20 C12 20 4 14.5 4 8.8 C4 6.1 6.1 4.2 8.5 4.2 C10.1 4.2 11.4 5.1 12 6.4 C12.6 5.1 13.9 4.2 15.5 4.2 C17.9 4.2 20 6.1 20 8.8 C20 14.5 12 20 12 20 Z"
            fill="#E8989A"
            stroke="#D66D67"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <circle cx="8.8" cy="8.4" r="1.1" fill="#FDF6E9" opacity="0.8" />
        </svg>
      );
    case "star":
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M12 3 L14.7 8.8 L21 9.6 L16.3 14 L17.5 20.3 L12 17.2 L6.5 20.3 L7.7 14 L3 9.6 L9.3 8.8 Z"
            fill="#F6D574"
            stroke="#D4A84E"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
        </svg>
      );
    case "cake":
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          {/* candle */}
          <rect x="11" y="5" width="2" height="4.5" rx="0.8" fill="#E8989A" />
          <path
            d="M12 2.2 C13.2 3.6 13.2 4.8 12 5 C10.8 4.8 10.8 3.6 12 2.2 Z"
            fill="#F6D574"
            stroke="#D4A84E"
            strokeWidth="0.8"
          />
          {/* cake body */}
          <rect
            x="4.5"
            y="10"
            width="15"
            height="9.5"
            rx="3"
            fill="#FDF6E9"
            stroke="#5C4638"
            strokeWidth="1.5"
          />
          {/* icing */}
          <path
            d="M4.5 13 C6.5 15 8.5 11.5 10.5 13.5 C12 15 13.5 12 15.5 13.5 C17 14.8 18.2 13.2 19.5 12.8 V12 C19.5 10.8 18.4 10 17.2 10 H6.8 C5.6 10 4.5 10.8 4.5 12 Z"
            fill="#F5D6D3"
          />
          <circle cx="9" cy="16.5" r="0.9" fill="#D66D67" />
          <circle cx="15" cy="16.5" r="0.9" fill="#D66D67" />
        </svg>
      );
    case "snowflake":
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <circle cx="12" cy="12" r="9.5" fill="#E8F1F8" stroke="#6A9AC4" strokeWidth="1.4" />
          <g stroke="#6A9AC4" strokeWidth="1.7" strokeLinecap="round">
            <path d="M12 5.2 V18.8" />
            <path d="M6.1 8.6 L17.9 15.4" />
            <path d="M17.9 8.6 L6.1 15.4" />
            <path d="M10.4 7.2 L12 8.8 L13.6 7.2" strokeWidth="1.2" />
            <path d="M10.4 16.8 L12 15.2 L13.6 16.8" strokeWidth="1.2" />
          </g>
          <circle cx="12" cy="12" r="2.1" fill="#FDF6E9" stroke="#6A9AC4" strokeWidth="1.3" />
        </svg>
      );
    case "flower":
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <circle cx="12" cy="6.8" r="3.4" fill="#F5D6D3" stroke="#E8989A" strokeWidth="1.2" />
          <circle cx="16.9" cy="10.4" r="3.4" fill="#F5D6D3" stroke="#E8989A" strokeWidth="1.2" />
          <circle cx="15" cy="16.2" r="3.4" fill="#F5D6D3" stroke="#E8989A" strokeWidth="1.2" />
          <circle cx="9" cy="16.2" r="3.4" fill="#F5D6D3" stroke="#E8989A" strokeWidth="1.2" />
          <circle cx="7.1" cy="10.4" r="3.4" fill="#F5D6D3" stroke="#E8989A" strokeWidth="1.2" />
          <circle cx="12" cy="12" r="3" fill="#F6D574" stroke="#D4A84E" strokeWidth="1.2" />
        </svg>
      );
  }
}
