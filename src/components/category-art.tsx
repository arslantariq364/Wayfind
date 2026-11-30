// Line-art backdrops for category cards (landing page + dashboard opportunity cards). Stroke-only drawings in
// `currentColor`, so they pick up the theme (fg at rest, accent on hover) in
// both light and dark mode, cost no network requests and stay crisp at any size.

import type { Category } from "@/lib/types";

const ART: Record<Category, React.ReactNode> = {
  // Lanyard ID badge
  internships: (
    <>
      <path d="M86 -8 L120 66 L154 -8" />
      <g transform="rotate(-8 120 136)">
        <rect x="112" y="60" width="16" height="14" rx="3" />
        <rect x="70" y="72" width="100" height="130" rx="14" className="fill-current/15" />
        <rect x="106" y="84" width="28" height="5" rx="2.5" />
        <circle cx="120" cy="120" r="21" className="fill-current/25" />
        <circle cx="120" cy="114" r="7" />
        <path d="M106 134 C109 125 131 125 134 134" />
        <path d="M90 156 H150 M100 170 H140" />
        <rect x="96" y="182" width="48" height="10" rx="5" className="fill-current/30" />
      </g>
    </>
  ),
  // Laptop with a rocket launching from the screen: building and shipping a project
  hackathons: (
    <>
      <rect x="44" y="96" width="136" height="88" rx="9" className="fill-current/15" />
      <path d="M44 108 C44 101.4 49.4 96 56 96 H168 C174.6 96 180 101.4 180 108 V110 H44 Z" className="fill-current/30" />
      <path d="M62 128 L72 136 L62 144 M80 144 H100 M62 160 H118" />
      <path d="M28 184 H196 L188 200 C186.5 203 183.5 204 180 204 H44 C40.5 204 37.5 203 36 200 Z" className="fill-current/25" />
      <path d="M100 192 H124" />
      <path d="M128 150 C136 136 146 124 156 114" strokeDasharray="3 6" />
      <g transform="translate(176 88) rotate(42)">
        <path d="M0 -38 C13 -26 15 -4 11 18 H-11 C-15 -4 -13 -26 0 -38 Z" className="fill-current/15" />
        <circle cx="0" cy="-12" r="6" className="fill-current/40" />
        <path d="M-11 6 L-22 22 L-11 18 Z M11 6 L22 22 L11 18 Z" className="fill-current/30" />
        <path d="M-6 18 C-5 28 0 34 0 34 C0 34 5 28 6 18" className="fill-current/30" />
      </g>
      <path d="M206 34 L209 42 L217 45 L209 48 L206 56 L203 48 L195 45 L203 42 Z" className="fill-current/40" />
      <path d="M118 58 L120 63 L125 65 L120 67 L118 72 L116 67 L111 65 L116 63 Z" />
    </>
  ),
  // Graduation cap and a ribboned diploma
  scholarships: (
    <>
      <path d="M120 46 L204 80 L120 114 L36 80 Z" className="fill-current/15" />
      <path d="M68 94 V128 C68 141 91 152 120 152 C149 152 172 141 172 128 V94" className="fill-current/25" />
      <path d="M120 80 L188 94 V138" />
      <path d="M182 138 H194 L192 158 H184 Z" className="fill-current/40" />
      <g transform="rotate(-6 125 190)">
        <rect x="56" y="176" width="138" height="28" rx="14" className="fill-current/15" />
        <path d="M70 176 V204" />
        <circle cx="154" cy="190" r="8" className="fill-current/40" />
        <path d="M149 197 L144 214 M159 197 L164 214" />
      </g>
    </>
  ),
  // Flask and a hexagonal molecule
  research: (
    <>
      <path d="M96 36 H136" />
      <path d="M104 36 V92 L66 170 C61 181 68 192 81 192 H151 C164 192 171 181 166 170 L128 92 V36" className="fill-current/15" />
      <path d="M78 150 C94 142 108 158 124 150 C138 143 148 147 158 152 L166 170 C171 181 164 192 151 192 H81 C68 192 61 181 66 170 Z" className="fill-current/30" />
      <circle cx="104" cy="172" r="4" />
      <circle cx="124" cy="164" r="3" />
      <circle cx="116" cy="124" r="2.5" />
      <path d="M192 52 L215 65 V91 L192 104 L169 91 V65 Z" />
      <path d="M215 65 L238 52 M192 104 V128 M169 65 L150 54" />
      <circle cx="192" cy="52" r="4" className="fill-current/40" />
      <circle cx="215" cy="91" r="4" className="fill-current/40" />
      <circle cx="169" cy="91" r="4" className="fill-current/40" />
      <circle cx="238" cy="52" r="5" className="fill-current/15" />
      <circle cx="192" cy="132" r="5" className="fill-current/15" />
      <circle cx="146" cy="52" r="5" className="fill-current/15" />
    </>
  ),
  // Stack of books with an open book on top
  courses: (
    <>
      <path d="M120 92 C104 80 82 78 60 82 V36 C82 32 104 36 120 48 Z" className="fill-current/15" />
      <path d="M120 92 C136 80 158 78 180 82 V36 C158 32 136 36 120 48 Z" className="fill-current/15" />
      <path d="M72 50 C86 48 100 50 110 56 M72 62 C86 60 100 62 110 68 M168 50 C154 48 140 50 130 56 M168 62 C154 60 140 62 130 68" />
      <rect x="58" y="108" width="128" height="26" rx="4" className="fill-current/30" />
      <path d="M70 108 V134 M164 108 V134" />
      <path d="M150 108 V126 L155 121 L160 126 V108" className="fill-current/40" />
      <rect x="68" y="134" width="120" height="26" rx="4" className="fill-current/15" />
      <path d="M150 134 V160 M158 134 V160" />
      <rect x="50" y="160" width="144" height="28" rx="4" className="fill-current/20" />
      <path d="M64 160 V188 M86 170 H150 M86 178 H128" />
    </>
  ),
  // Trophy marked with </> on a podium
  competitions: (
    <>
      <path d="M92 46 H148 V86 C148 104 136 116 120 116 C104 116 92 104 92 86 Z" className="fill-current/15" />
      <path d="M92 58 H76 C76 78 84 86 94 88 M148 58 H164 C164 78 156 86 146 88" />
      <path d="M111 72 L104 79 L111 86 M129 72 L136 79 L129 86 M123 68 L117 90" />
      <path d="M120 116 V136" />
      <path d="M104 136 H136 V148 H104 Z" className="fill-current/30" />
      <rect x="96" y="148" width="48" height="70" rx="3" className="fill-current/15" />
      <rect x="48" y="174" width="48" height="44" rx="3" className="fill-current/25" />
      <rect x="144" y="188" width="48" height="30" rx="3" className="fill-current/20" />
      <path d="M200 52 L203 61 L212 64 L203 67 L200 76 L197 67 L188 64 L197 61 Z" className="fill-current/40" />
      <path d="M44 108 L46 114 L52 116 L46 118 L44 124 L42 118 L36 116 L42 114 Z" />
    </>
  ),
  // Calendar page with a marked date, a location pin and an event ticket
  events: (
    <>
      <rect x="44" y="56" width="128" height="120" rx="12" className="fill-current/15" />
      <path d="M44 68 C44 61.4 49.4 56 56 56 H160 C166.6 56 172 61.4 172 68 V84 H44 Z" className="fill-current/30" />
      <path d="M76 44 V66 M140 44 V66" />
      <circle cx="74" cy="106" r="5" />
      <circle cx="98" cy="106" r="5" />
      <circle cx="122" cy="106" r="5" />
      <circle cx="146" cy="106" r="5" />
      <circle cx="74" cy="134" r="5" />
      <rect x="88" y="124" width="20" height="20" rx="5" className="fill-current/40" />
      <circle cx="122" cy="134" r="5" />
      <circle cx="74" cy="160" r="5" />
      <circle cx="98" cy="160" r="5" />
      <path d="M200 92 C200 79 190 70 178 70 C166 70 156 79 156 92 C156 108 178 128 178 128 C178 128 200 108 200 92 Z" className="fill-current/25" />
      <circle cx="178" cy="92" r="7" className="fill-current/40" />
      <g transform="rotate(-10 176 196)">
        <path d="M132 180 H220 V190 C214 190 214 202 220 202 V212 H132 V202 C138 202 138 190 132 190 Z" className="fill-current/20" />
        <path d="M156 182 V210" strokeDasharray="3 4" />
        <path d="M168 192 H206 M168 200 H194" />
      </g>
    </>
  ),
  // Briefcase with a rising growth line
  jobs: (
    <>
      <path d="M100 98 V86 C100 80 104 76 110 76 H130 C136 76 140 80 140 86 V98" />
      <rect x="54" y="98" width="132" height="92" rx="12" className="fill-current/15" />
      <path d="M54 130 C90 142 150 142 186 130" />
      <rect x="112" y="126" width="16" height="13" rx="3" className="fill-current/40" />
      <path d="M150 66 L172 48 L190 60 L222 26" />
      <path d="M206 26 H222 V42" />
    </>
  ),
};

export function CategoryArt({ category }: { category: Category }) {
  return (
    <svg
      viewBox="0 0 240 240"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className="size-full overflow-visible"
    >
      {ART[category]}
    </svg>
  );
}
