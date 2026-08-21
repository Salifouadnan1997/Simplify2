import React from 'react';

interface SimplifyLogoProps {
  className?: string;
  size?: number | string;
  isLoader?: boolean;
}

export default function SimplifyLogo({ className = "w-8 h-8", size, isLoader = false }: SimplifyLogoProps) {
  const widthHeight = size || "100%";
  
  return (
    <svg
      width={widthHeight}
      height={widthHeight}
      viewBox="0 0 240 240"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`${className} transition-all ${isLoader ? 'animate-pulse' : ''}`}
    >
      <style>{`
        @keyframes logoSpinCw {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
        @keyframes logoSpinCcw {
          from { transform: rotate(0deg); }
          to { transform: rotate(-360deg); }
        }
        @keyframes logoDash {
          0% { stroke-dashoffset: 200; opacity: 0; }
          50% { stroke-dashoffset: 0; opacity: 1; }
          100% { stroke-dashoffset: -200; opacity: 0; }
        }
        .animate-spin-cw {
          transform-origin: 120px 120px;
          animation: logoSpinCw ${isLoader ? '12s' : '25s'} linear infinite;
        }
        .animate-spin-ccw {
          transform-origin: 120px 120px;
          animation: logoSpinCcw ${isLoader ? '8s' : '18s'} linear infinite;
        }
        .animate-glow-trace {
          stroke-dasharray: 100 200;
          animation: logoDash 2.5s ease-in-out infinite;
        }
      `}</style>
      <defs>
        {/* Dynamic Blue Gradient for the top curve and arrow */}
        <linearGradient id="simplify-blue-grad" x1="0.1" y1="0.1" x2="0.9" y2="0.9">
          <stop offset="0%" stopColor="#1e40af" />
          <stop offset="50%" stopColor="#3b82f6" />
          <stop offset="100%" stopColor="#06b6d4" />
        </linearGradient>
        
        {/* Dynamic Teal Gradient for the bottom curve and pen nib */}
        <linearGradient id="simplify-teal-grad" x1="0.1" y1="0.1" x2="0.9" y2="0.9">
          <stop offset="0%" stopColor="#3b82f6" />
          <stop offset="50%" stopColor="#0ea5e9" />
          <stop offset="100%" stopColor="#0d9488" />
        </linearGradient>

        <linearGradient id="simplify-nib-grad" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0%" stopColor="#0d9488" />
          <stop offset="100%" stopColor="#14b8a6" />
        </linearGradient>

        <filter id="logo-drop-shadow" x="-20%" y="-20%" width="140%" height="140%">
          <feDropShadow dx="0" dy="6" stdDeviation="8" floodColor="#1e293b" floodOpacity="0.15" />
        </filter>
        
        <filter id="glow" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="5" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      {/* Rotating outer tech orbits */}
      <circle
        cx="120"
        cy="120"
        r="105"
        stroke="url(#simplify-blue-grad)"
        strokeWidth="1"
        strokeDasharray="4 12"
        opacity={isLoader ? 0.3 : 0.15}
        className="animate-spin-cw"
      />
      
      <circle
        cx="120"
        cy="120"
        r="92"
        stroke="url(#simplify-teal-grad)"
        strokeWidth="1.5"
        strokeDasharray="40 100"
        opacity={isLoader ? 0.4 : 0.2}
        className="animate-spin-ccw"
      />

      <g filter="url(#logo-drop-shadow)">
        {/* Main upper S-curve swoosh (Blue-Teal) */}
        <path
          d="M 175 55 
             C 155 35, 110 30, 95 60 
             C 80 90, 110 115, 140 120
             C 175 125, 195 160, 180 190
             C 165 220, 120 225, 95 205
             C 110 215, 145 215, 160 195
             C 175 175, 160 145, 130 140
             C 100 135, 70 110, 80 80
             C 90 50, 130 45, 155 60
             Z"
          fill="url(#simplify-blue-grad)"
          opacity="1"
        />

        {/* Lower overlap swoosh (Vibrant Teal-Green) */}
        <path
          d="M 140 120
             C 175 125, 195 160, 180 190
             C 165 220, 110 220, 85 185
             L 95 165
             C 115 195, 150 195, 160 180
             C 170 165, 155 145, 130 140
             C 105 135, 85 125, 80 110
             Z"
          fill="url(#simplify-teal-grad)"
          opacity="0.95"
        />

        {/* Dynamic hand-drawn line trace */}
        {isLoader && (
          <path
            d="M 155 60 C 110 45, 80 110, 130 140 C 160 145, 175 175, 160 195"
            fill="none"
            stroke="#38bdf8"
            strokeWidth="4"
            strokeLinecap="round"
            filter="url(#glow)"
            className="animate-glow-trace"
          />
        )}

        {/* Arrow elements on top right */}
        <g>
          {/* Main Arrow */}
          <path
            d="M 152 72 L 195 29 L 195 54 L 182 54 L 182 41 L 169 54 Z"
            fill="url(#simplify-blue-grad)"
            opacity="1"
          />
          {/* Arrow Tip */}
          <path
            d="M 195 29 L 165 29 L 180 44 Z"
            fill="url(#simplify-blue-grad)"
            opacity="1"
          />
        </g>

        {/* Stylized Fountain Pen Nib at bottom left */}
        <g style={{ transformOrigin: "45px 215px" }}>
          <path
            d="M 100 160 
               L 75 185
               L 45 215
               L 75 210
               L 100 185 
               Z"
            fill="url(#simplify-nib-grad)"
          />
          <line x1="45" y1="215" x2="78" y2="182" stroke="#ffffff" strokeWidth="2.5" strokeLinecap="round" />
          <circle cx="78" cy="182" r="4.5" fill="#ffffff" />
        </g>
      </g>
    </svg>
  );
}

