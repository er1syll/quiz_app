export function EagleIllustration({ className = "w-48 h-44" }: { className?: string }) {
  return (
    <svg viewBox="0 0 200 180" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-hidden="true">
      {Array.from({ length: 16 }).map((_, i) => {
        const angle = (i * 22.5 * Math.PI) / 180;
        const x1 = 100 + 36 * Math.cos(angle);
        const y1 = 80 + 36 * Math.sin(angle);
        const x2 = 100 + 54 * Math.cos(angle);
        const y2 = 80 + 54 * Math.sin(angle);
        return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#FFC500" strokeWidth="2.5" strokeLinecap="round" />;
      })}
      
      <circle cx="100" cy="80" r="28" fill="#FFC500" opacity="0.15" />
      <circle cx="100" cy="80" r="20" fill="#FFC500" opacity="0.3" />
      <circle cx="100" cy="80" r="14" fill="#FFC500" opacity="0.8" />

      <path d="M 90 120 L 75 155 L 85 152 L 92 162 L 100 155 L 108 162 L 115 152 L 125 155 L 110 120 Z" fill="#0090A8" stroke="#00AFCA" strokeWidth="1" strokeLinejoin="round" />
      <path d="M 90 85 C 75 75 50 65 30 65 C 45 75 60 95 85 105 Z" fill="#0090A8" />
      <path d="M 110 85 C 125 75 150 65 170 65 C 155 75 140 95 115 105 Z" fill="#0090A8" />

      <path d="M 90 85 C 70 60 40 45 15 40 L 22 55 L 10 65 L 25 72 L 15 85 L 32 88 L 25 100 C 45 95 70 105 88 110 Z" fill="#00AFCA" stroke="#00AFCA" strokeWidth="1" strokeLinejoin="round" />
      <path d="M 110 85 C 130 60 160 45 185 40 L 178 55 L 190 65 L 175 72 L 185 85 L 168 88 L 175 100 C 155 95 130 105 112 110 Z" fill="#00AFCA" stroke="#00AFCA" strokeWidth="1" strokeLinejoin="round" />

      <path d="M 90 85 C 70 60 40 45 15 40 C 35 45 60 65 85 85 Z" fill="#FFC500" opacity="0.6" />
      <path d="M 110 85 C 130 60 160 45 185 40 C 165 45 140 65 115 85 Z" fill="#FFC500" opacity="0.6" />

      <path d="M 85 85 C 80 100 85 120 100 125 C 115 120 120 100 115 85 Z" fill="#00AFCA" />
      <path d="M 95 95 L 100 100 L 105 95 M 92 105 L 97 110 L 102 105 M 102 102 L 107 107 L 112 102" stroke="#0090A8" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" fill="none" />

      <path d="M 85 85 L 90 65 C 92 58 100 55 110 56 C 114 56 116 58 116 60 L 116 68 L 110 85 Z" fill="#00AFCA" />
      <path d="M 112 56 C 125 56 135 62 135 72 C 125 74 118 72 116 68 L 116 60 Z" fill="#FFC500" />
      <path d="M 116 64 C 124 65 130 67 133 70" stroke="#1a1a2e" strokeWidth="1.5" strokeLinecap="round" fill="none" />
      <circle cx="120" cy="59.5" r="1.2" fill="#1a1a2e" opacity="0.7" />

      <circle cx="106" cy="60" r="4" fill="#0090A8" />
      <circle cx="106" cy="60" r="2" fill="white" />
      <circle cx="106.5" cy="60" r="1" fill="#1a1a2e" />
      <path d="M 103 57 L 107 59 L 111 57" stroke="#1a1a2e" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <path d="M 96 66 Q 102 70 108 67" stroke="#0090A8" strokeWidth="1.5" strokeLinecap="round" fill="none" />
    </svg>
  );
}
