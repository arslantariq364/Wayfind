import type { AvatarPresetId } from "@/lib/avatars";

/**
 * Illustrated character avatars, drawn in a flat, friendly style.
 * One shared rig (64×64 canvas, head centred at 32,28, shoulders filling the
 * bottom) so every character has the same scale and eye line, and reads well
 * from 24px in the sidebar up to the 64px picker tiles. No outlines, no
 * gradients: flat shapes with one shade tone, which keeps them crisp when small.
 */

type Skin = { base: string; shade: string };

const SKIN = {
  porcelain: { base: "#FBDCC8", shade: "#EDB99D" },
  peach: { base: "#F3C6A5", shade: "#DFA27D" },
  honey: { base: "#DDA374", shade: "#C2845A" },
  bronze: { base: "#B4774D", shade: "#975E39" },
  umber: { base: "#8A5638", shade: "#6E4129" },
} satisfies Record<string, Skin>;

const INK = "#2B2321";
const LIP = "#8E3B2F";

type Character = {
  bg: string;
  skin: Skin;
  shirt: string;
  shirtShade: string;
  /** Drawn before the body: long hair, buns, hijab drape. */
  back?: React.ReactNode;
  /** Drawn over the shoulders: collars, lapels, straps. */
  outfit?: React.ReactNode;
  /** Drawn over the face: hair, hats, glasses, beards. */
  front?: React.ReactNode;
  hideEars?: boolean;
  brow?: string;
  mouth?: "smile" | "grin" | "soft";
};

const FACE = "M21 27 C21 19.5 26 15.5 32 15.5 C38 15.5 43 19.5 43 27 L43 30 C43 36.6 38.2 41 32 41 C25.8 41 21 36.6 21 30 Z";

const CHARACTERS: Record<AvatarPresetId, Character> = {
  // Sleek dark bob with a side-swept fringe.
  ava: {
    bg: "#FFD9C7",
    skin: SKIN.peach,
    shirt: "#2A9D8F",
    shirtShade: "#21867A",
    brow: "#3B2620",
    mouth: "grin",
    back: <path d="M17.5 31 C16.5 18 23.5 11.5 32 11.5 C40.5 11.5 47.5 18 46.5 31 L46.5 40.5 C46.5 42.5 45 43.5 43 43.5 L21 43.5 C19 43.5 17.5 42.5 17.5 40.5 Z" fill="#3B2620" />,
    front: (
      <>
        <path d="M20.6 27.5 C20 18 25.5 13.2 32.5 13.2 C39.5 13.2 44.2 18.2 43.4 27 C41.4 22.4 37 19.6 30.5 20.4 C26.4 20.9 23 23.6 20.6 27.5 Z" fill="#3B2620" />
      </>
    ),
  },
  // Short fade, neat beard, round glasses, mustard knit.
  marcus: {
    bg: "#CFE3FF",
    skin: SKIN.umber,
    shirt: "#E9B949",
    shirtShade: "#D3A133",
    brow: "#1E1614",
    mouth: "smile",
    outfit: <path d="M26.2 47.7 C28.4 51 35.6 51 37.8 47.7" stroke="#C99630" strokeWidth="2.4" fill="none" strokeLinecap="round" />,
    front: (
      <>
        <path d="M21.2 25.2 C21 17.6 25.8 14 32 14 C38.2 14 43 17.6 42.8 25.2 C40.4 21 36.6 19.6 32 19.6 C27.4 19.6 23.6 21 21.2 25.2 Z" fill="#1E1614" />
        <path d="M21.3 30.5 C21.6 37 26.2 41.6 32 41.6 C37.8 41.6 42.4 37 42.7 30.5 L41.2 32 C40 36.4 36.8 38 32 38 C27.2 38 24 36.4 22.8 32 Z" fill="#1E1614" />
        <g fill="none" stroke="#1B1B1F" strokeWidth="1.1">
          <circle cx="27.3" cy="29" r="3.3" />
          <circle cx="36.7" cy="29" r="3.3" />
          <path d="M30.6 28.6 C31.5 27.9 32.5 27.9 33.4 28.6" />
          <path d="M24 28.6 L22 28.2 M40 28.6 L42 28.2" />
        </g>
      </>
    ),
  },
  // Hijab in dusty rose, draped over the shoulders.
  leila: {
    bg: "#E4DBFF",
    skin: SKIN.honey,
    shirt: "#C97B8A",
    shirtShade: "#B4687A",
    brow: "#3A2620",
    mouth: "smile",
    hideEars: true,
    back: <path d="M16.5 31 C16.5 18 23.5 11 32 11 C40.5 11 47.5 18 47.5 31 L47.5 43 C47.5 47.5 51 50 52.5 53 L11.5 53 C13 50 16.5 47.5 16.5 43 Z" fill="#C97B8A" />,
    outfit: (
      <>
        <path d="M18 45 C22 50.5 27 52.5 32 52.5 C37 52.5 42 50.5 46 45 C44.5 52 39 56.5 32 56.5 C25 56.5 19.5 52 18 45 Z" fill="#B4687A" />
      </>
    ),
    front: (
      <path
        d="M32 11 C23.5 11 16.5 18 16.5 31 L16.5 43 C19.5 47 25 49 32 49 C39 49 44.5 47 47.5 43 L47.5 31 C47.5 18 40.5 11 32 11 Z M32 16.4 C26.6 16.4 22.4 20.2 22.4 27 L22.4 30 C22.4 36 26.6 40.2 32 40.2 C37.4 40.2 41.6 36 41.6 30 L41.6 27 C41.6 20.2 37.4 16.4 32 16.4 Z"
        fill="#D88C9A"
        fillRule="evenodd"
      />
    ),
  },
  // Textured black hair, navy hoodie with drawstrings.
  kenji: {
    bg: "#C9F0DE",
    skin: SKIN.porcelain,
    shirt: "#3D5A80",
    shirtShade: "#314A6A",
    brow: "#1A1A1D",
    mouth: "grin",
    outfit: (
      <>
        <path d="M19.5 48.5 C19.5 44 23.5 42.6 27 43.4 C28.4 46.6 35.6 46.6 37 43.4 C40.5 42.6 44.5 44 44.5 48.5 C44.5 52 39.5 53.6 32 53.6 C24.5 53.6 19.5 52 19.5 48.5 Z" fill="#314A6A" />
        <path d="M28.6 51 V58 M35.4 51 V58" stroke="#E8EDF3" strokeWidth="1.3" strokeLinecap="round" />
        <circle cx="28.6" cy="58.4" r="0.9" fill="#E8EDF3" />
        <circle cx="35.4" cy="58.4" r="0.9" fill="#E8EDF3" />
      </>
    ),
    front: (
      <path
        d="M20.4 27.2 C18.6 16.8 25 11 32.6 11.4 C40.6 11.8 45.6 17.4 43.6 27 L42.2 22.4 L39.4 24.6 L37.8 19.8 L34 23 L31.4 19.4 L27.6 23.2 L25.6 20.4 L22.6 24 Z"
        fill="#1A1A1D"
      />
    ),
  },
  // Big natural curls, warm smile, coral top.
  sofia: {
    bg: "#FFEBB0",
    skin: SKIN.bronze,
    shirt: "#F07167",
    shirtShade: "#D85D54",
    brow: "#2A1A14",
    mouth: "grin",
    back: (
      <g fill="#2A1A14">
        <circle cx="32" cy="22" r="14" />
        <circle cx="20" cy="26" r="7" />
        <circle cx="44" cy="26" r="7" />
        <circle cx="18.5" cy="35" r="6.5" />
        <circle cx="45.5" cy="35" r="6.5" />
        <circle cx="20.5" cy="42.5" r="5" />
        <circle cx="43.5" cy="42.5" r="5" />
      </g>
    ),
    front: (
      <g fill="#2A1A14">
        <circle cx="25" cy="17.5" r="5.2" />
        <circle cx="32" cy="15.2" r="5.4" />
        <circle cx="39" cy="17.5" r="5.2" />
        <circle cx="22" cy="22.5" r="3.6" />
        <circle cx="42" cy="22.5" r="3.6" />
      </g>
    ),
  },
  // Knit beanie with a fold, light stubble, olive jacket.
  noah: {
    bg: "#CDE8F6",
    skin: SKIN.peach,
    shirt: "#6B8F71",
    shirtShade: "#587A5E",
    brow: "#9A5B2E",
    mouth: "smile",
    outfit: (
      <>
        <path d="M27 46.4 L32 52 L37 46.4" fill="#F4F1EA" />
        <path d="M24.5 47 L32 56 L26.5 64 M39.5 47 L32 56 L37.5 64" stroke="#587A5E" strokeWidth="1.6" fill="none" strokeLinejoin="round" />
      </>
    ),
    front: (
      <>
        <path d="M21.5 30.8 C22 37 26.4 41.2 32 41.2 C37.6 41.2 42 37 42.5 30.8 C40.5 34.6 37 36 32 36 C27 36 23.5 34.6 21.5 30.8 Z" fill="#B97A4C" opacity="0.45" />
        <path d="M20.6 24 C20.6 14.6 25.8 10 32 10 C38.2 10 43.4 14.6 43.4 24 Z" fill="#E4572E" />
        <rect x="19.6" y="20.6" width="24.8" height="5.6" rx="2.8" fill="#C8461F" />
        <path d="M24 21 V25.8 M27.5 21 V25.8 M31 21 V25.8 M34.5 21 V25.8 M38 21 V25.8" stroke="#E4572E" strokeWidth="0.9" />
        <circle cx="32" cy="9" r="3" fill="#F4F1EA" />
      </>
    ),
  },
  // High bun, gold hoops, violet top.
  amara: {
    bg: "#FFD6E5",
    skin: SKIN.umber,
    shirt: "#7B5EA7",
    shirtShade: "#674C91",
    brow: "#1A1210",
    mouth: "grin",
    back: <circle cx="32" cy="11.6" r="5.6" fill="#1A1210" />,
    outfit: <path d="M25.5 47.6 C27 52.5 37 52.5 38.5 47.6" fill="#674C91" />,
    front: (
      <>
        <path d="M21 25.5 C21 17.5 26 14 32 14 C38 14 43 17.5 43 25.5 C41 20.6 37 18.6 32 18.6 C27 18.6 23 20.6 21 25.5 Z" fill="#1A1210" />
        <path d="M28 15 C30 13.6 34 13.6 36 15" stroke="#1A1210" strokeWidth="3" strokeLinecap="round" />
        <circle cx="20.8" cy="34.2" r="2.1" fill="none" stroke="#F2C14E" strokeWidth="1.2" />
        <circle cx="43.2" cy="34.2" r="2.1" fill="none" stroke="#F2C14E" strokeWidth="1.2" />
      </>
    ),
  },
  // Silver side-part and beard, navy blazer over a white shirt.
  elias: {
    bg: "#DDEBD5",
    skin: SKIN.porcelain,
    shirt: "#24345A",
    shirtShade: "#1B2846",
    brow: "#8E8E93",
    mouth: "smile",
    outfit: (
      <>
        <path d="M26.6 46.6 L32 64 L37.4 46.6 Z" fill="#F7F7F5" />
        <path d="M30.6 52 L32 50.4 L33.4 52 L32.6 64 L31.4 64 Z" fill="#B8423A" />
        <path d="M26.6 46.6 L24 49 L27.5 53 L26 55 L32 64 Z M37.4 46.6 L40 49 L36.5 53 L38 55 L32 64 Z" fill="#2E4170" />
      </>
    ),
    front: (
      <>
        <path d="M21.4 30.6 C21.8 37.2 26.4 41.8 32 41.8 C37.6 41.8 42.2 37.2 42.6 30.6 L41 31.6 C39.4 35.2 36.2 36.4 32 36.4 C27.8 36.4 24.6 35.2 23 31.6 Z" fill="#C9C9CC" />
        <path d="M28.6 34 C30.6 33 33.4 33 35.4 34" stroke="#C9C9CC" strokeWidth="1.6" strokeLinecap="round" fill="none" />
        <path d="M20.8 26.4 C20 17.4 25.6 13 32.4 13 C39.2 13 44 17.4 43.2 26.4 C42.6 22.4 40.8 20.2 38 19.2 C33.6 20.6 28.2 20.4 24.6 18.6 C22.4 20.4 21.2 23 20.8 26.4 Z" fill="#B9B9BE" />
        <path d="M24.6 18.6 C28.2 20.4 33.6 20.6 38 19.2" stroke="#9C9CA2" strokeWidth="0.9" fill="none" />
      </>
    ),
  },
};

function Mouth({ kind }: { kind: Character["mouth"] }) {
  if (kind === "grin") {
    return (
      <>
        <path d="M28.4 34 C29.4 37.6 34.6 37.6 35.6 34 Z" fill={LIP} />
        <path d="M29 34 L35 34 C34.9 34.9 34.4 35.4 32 35.4 C29.6 35.4 29.1 34.9 29 34 Z" fill="#FFFFFF" />
      </>
    );
  }
  if (kind === "soft") {
    return <path d="M29.6 35 C30.8 35.8 33.2 35.8 34.4 35" stroke={LIP} strokeWidth="1.3" strokeLinecap="round" fill="none" />;
  }
  return <path d="M28.6 34.4 C30.2 36.6 33.8 36.6 35.4 34.4" stroke={LIP} strokeWidth="1.4" strokeLinecap="round" fill="none" />;
}

export function AvatarArt({
  preset,
  size,
  title,
  className,
}: {
  preset: AvatarPresetId;
  size?: number;
  title?: string;
  className?: string;
}) {
  const c = CHARACTERS[preset];
  const { base, shade } = c.skin;

  return (
    <svg
      viewBox="0 0 64 64"
      width={size}
      height={size}
      className={className}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      <rect width="64" height="64" fill={c.bg} />
      <g transform="translate(32 48) scale(1.12) translate(-32 -48)">
      {c.back}

      {/* Shoulders + neck */}
      <path d="M9 64 C9 53.5 17.5 47 32 47 C46.5 47 55 53.5 55 64 Z" fill={c.shirt} />
      <path d="M9 64 C9 58 11 54 14.5 51.5 C15.5 56 16 60 16 64 Z M55 64 C55 58 53 54 49.5 51.5 C48.5 56 48 60 48 64 Z" fill={c.shirtShade} />
      <path d="M27 35 H37 V46.5 C37 49.8 27 49.8 27 46.5 Z" fill={base} />
      <path d="M27 37.5 C30 40.6 34 40.6 37 37.5 V41 C34 43.4 30 43.4 27 41 Z" fill={shade} />
      {c.outfit}

      {/* Head */}
      {!c.hideEars && (
        <>
          <ellipse cx="21.2" cy="29.6" rx="2.6" ry="3.2" fill={base} />
          <ellipse cx="42.8" cy="29.6" rx="2.6" ry="3.2" fill={base} />
          <ellipse cx="21.4" cy="29.8" rx="1.2" ry="1.7" fill={shade} />
          <ellipse cx="42.6" cy="29.8" rx="1.2" ry="1.7" fill={shade} />
        </>
      )}
      <path d={FACE} fill={base} />

      {/* Face */}
      <circle cx="25.6" cy="33" r="1.9" fill="#FF7A6B" opacity="0.22" />
      <circle cx="38.4" cy="33" r="1.9" fill="#FF7A6B" opacity="0.22" />
      <path d="M25.4 25.6 C26.4 24.8 28 24.6 29.2 25.1 M34.8 25.1 C36 24.6 37.6 24.8 38.6 25.6" stroke={c.brow ?? INK} strokeWidth="1.3" strokeLinecap="round" fill="none" />
      <ellipse cx="27.3" cy="29" rx="1.25" ry="1.55" fill={INK} />
      <ellipse cx="36.7" cy="29" rx="1.25" ry="1.55" fill={INK} />
      <path d="M32.2 29.8 C31.4 31.6 31 32.4 32.6 32.6" stroke={shade} strokeWidth="1.2" strokeLinecap="round" fill="none" />
      <Mouth kind={c.mouth} />

      {c.front}
      </g>
    </svg>
  );
}
