interface CalmArtworkProps {
  variant?: string;
  className?: string;
}

export function CalmArtwork({ variant = 'calm-wave', className = 'w-full h-full' }: CalmArtworkProps) {
  if (variant === 'breath-rings') {
    return (
      <svg
        viewBox="0 0 400 220"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={className}
        aria-hidden="true"
      >
        <rect width="400" height="220" rx="12" fill="#F0F9FF" />
        <circle cx="200" cy="110" r="88" fill="#E0F2FE" />
        <circle cx="200" cy="110" r="62" fill="#BAE6FD" fillOpacity="0.65" />
        <circle cx="200" cy="110" r="36" fill="#0284C7" fillOpacity="0.18" />
        <circle cx="200" cy="110" r="14" fill="#0D9488" fillOpacity="0.7" />
        <path
          d="M42 184C96 154 148 164 200 158C252 152 308 134 362 154"
          stroke="#0284C7"
          strokeOpacity="0.35"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  if (variant === 'horizon-bridge') {
    return (
      <svg
        viewBox="0 0 400 220"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={className}
        aria-hidden="true"
      >
        <rect width="400" height="220" rx="12" fill="#F0FDFA" />
        <circle cx="290" cy="68" r="34" fill="#CCFBF1" />
        <path
          d="M0 162C75 130 140 132 212 154C284 176 340 156 400 134V220H0V162Z"
          fill="#99F6E4"
          fillOpacity="0.45"
        />
        <path
          d="M0 184C92 156 178 168 262 178C324 185 366 172 400 164V220H0V184Z"
          fill="#0D9488"
          fillOpacity="0.22"
        />
      </svg>
    );
  }

  if (variant === 'lighthouse-calm') {
    return (
      <svg
        viewBox="0 0 400 220"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={className}
        aria-hidden="true"
      >
        <rect width="400" height="220" rx="12" fill="#F8FAFC" />
        <circle cx="110" cy="76" r="46" fill="#E0F2FE" />
        <path d="M126 76L360 32V120L126 76Z" fill="#BAE6FD" fillOpacity="0.35" />
        <rect x="96" y="74" width="28" height="94" rx="6" fill="#0284C7" fillOpacity="0.28" />
        <path
          d="M0 176C88 158 182 186 276 168C328 158 368 160 400 170V220H0V176Z"
          fill="#0284C7"
          fillOpacity="0.14"
        />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 400 220"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect width="400" height="220" rx="12" fill="#F0F9FF" />
      <circle cx="316" cy="64" r="38" fill="#E0F2FE" />
      <path
        d="M0 144C76 112 146 154 222 138C298 122 344 102 400 120V220H0V144Z"
        fill="#BAE6FD"
        fillOpacity="0.55"
      />
      <path
        d="M0 172C94 148 188 184 278 164C334 152 368 148 400 156V220H0V172Z"
        fill="#0D9488"
        fillOpacity="0.2"
      />
    </svg>
  );
}
