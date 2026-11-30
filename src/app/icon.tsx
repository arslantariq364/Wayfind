import { ImageResponse } from "next/og";

// Browser-tab icon: the Wayfind mark (same shape as <LogoMark />).
export const size = { width: 64, height: 64 };
export const contentType = "image/png";

export default function Icon() {
  return new ImageResponse(
    (
      <svg width="64" height="64" viewBox="0 0 32 32">
        <rect width="32" height="32" rx="9" fill="#101214" />
        <path d="M8 11.5 12 22l4-8 4 8 4-10.5" fill="none" stroke="#fafcfb" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="24" cy="9" r="2.4" fill="#22a861" />
      </svg>
    ),
    size,
  );
}
