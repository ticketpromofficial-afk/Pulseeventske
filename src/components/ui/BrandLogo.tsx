export function BrandLogoMark({ size = 32 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect width="40" height="40" rx="11" fill="#0B0D0C" />
      <rect x="0" y="0" width="40" height="4.5" rx="2" fill="#C8102E" />
      <rect x="0" y="35.5" width="40" height="4.5" rx="2" fill="#006B3F" />
      {/* Perforated ticket frame with geometric TP emblem */}
      <path
        d="M7.5 13.5C7.5 12.1193 8.61929 11 10 11H30C31.3807 11 32.5 12.1193 32.5 13.5V17.4C31.1193 17.4 30 18.5641 30 20C30 21.4359 31.1193 22.6 32.5 22.6V26.5C32.5 27.8807 31.3807 29 30 29H10C8.61929 29 7.5 27.8807 7.5 26.5V22.6C8.88071 22.6 10 21.4359 10 20C10 18.5641 8.88071 17.4 7.5 17.4V13.5Z"
        stroke="#FFFFFF"
        strokeWidth="1.9"
      />
      {/* T */}
      <path d="M12.5 16.5H19.5M16 16.5V24" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" />
      {/* P */}
      <path d="M22.2 24V16.5H25.2C26.7 16.5 27.6 17.35 27.6 18.7C27.6 20.05 26.7 20.9 25.2 20.9H22.2" stroke="#C8102E" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default function BrandLogo({
  size = 30,
  subtitle,
}: {
  size?: number;
  subtitle?: string;
}) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <BrandLogoMark size={size} />
      <span className="flex flex-col leading-none">
        <span
          className="font-extrabold tracking-tight text-[var(--ink)]"
          style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: size >= 30 ? "16px" : "14px" }}
        >
          Ticket<span style={{ color: "var(--a)" }}>Prom</span>
        </span>
        {subtitle && (
          <span className="text-[10px] font-medium text-[var(--mute)] tracking-wide mt-0.5">
            {subtitle}
          </span>
        )}
      </span>
    </span>
  );
}
