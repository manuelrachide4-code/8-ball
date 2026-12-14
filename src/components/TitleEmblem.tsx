import React from 'react';
import { getItemById } from '../game/catalog';

export const TitleEmblem: React.FC = () => (
  <svg
    viewBox="0 0 360 118"
    className="w-72 sm:w-80 h-auto select-none"
    role="img"
    aria-label="Real Pool 3D Championship Billiards"
  >
    <defs>
      <linearGradient id="goldFrame" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#fde68a" />
        <stop offset="50%" stopColor="#d4af37" />
        <stop offset="100%" stopColor="#926c15" />
      </linearGradient>
      <radialGradient id="eightBallGrad" cx="35%" cy="30%" r="70%">
        <stop offset="0%" stopColor="#4b5563" />
        <stop offset="45%" stopColor="#111827" />
        <stop offset="100%" stopColor="#030712" />
      </radialGradient>
    </defs>

    {/* Crossed cues silhouette */}
    <line x1="22" y1="98" x2="96" y2="20" stroke="#c89352" strokeWidth="4.5" strokeLinecap="round" />
    <line x1="96" y1="98" x2="22" y2="20" stroke="#c89352" strokeWidth="4.5" strokeLinecap="round" />
    <line x1="22" y1="98" x2="40" y2="79" stroke="#29170e" strokeWidth="6" strokeLinecap="round" />
    <line x1="96" y1="98" x2="78" y2="79" stroke="#29170e" strokeWidth="6" strokeLinecap="round" />

    {/* Center 8-ball crest */}
    <circle cx="59" cy="59" r="32" fill="url(#eightBallGrad)" stroke="url(#goldFrame)" strokeWidth="2.5" />
    <circle cx="59" cy="59" r="13.5" fill="#f8fafc" />
    <text
      x="59"
      y="65"
      textAnchor="middle"
      fill="#0f172a"
      fontSize="18"
      fontWeight="900"
      fontFamily="system-ui, -apple-system, sans-serif"
    >
      8
    </text>

    {/* Championship title lockup */}
    <text
      x="110"
      y="54"
      fill="#f8fafc"
      fontSize="36"
      fontWeight="900"
      letterSpacing="1.5"
      fontFamily="system-ui, -apple-system, sans-serif"
    >
      REAL POOL
    </text>
    <rect x="112" y="64" width="64" height="26" rx="4" fill="url(#goldFrame)" />
    <text
      x="144"
      y="83"
      textAnchor="middle"
      fill="#111827"
      fontSize="17"
      fontWeight="900"
      letterSpacing="1"
      fontFamily="system-ui, -apple-system, sans-serif"
    >
      3D
    </text>
    <text
      x="186"
      y="82"
      fill="#d4af37"
      fontSize="13"
      fontWeight="700"
      letterSpacing="2.8"
      fontFamily="system-ui, -apple-system, sans-serif"
    >
      PRO TOUR
    </text>
  </svg>
);

export const AvatarBadge: React.FC<{ avatarId: string; size?: number; active?: boolean }> = ({
  avatarId,
  size = 38,
  active = false,
}) => {
  const item = getItemById(avatarId);
  const bg = item?.primaryColor ?? '#1e293b';
  const rim = active ? '#34d399' : (item?.secondaryColor ?? '#d4af37');
  const fg = item?.accentColor ?? '#f8fafc';
  const initials = (item?.name ?? 'P').slice(0, 2).toUpperCase();

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      className="shrink-0"
      aria-hidden="true"
    >
      <circle cx="20" cy="20" r="18" fill={bg} stroke={rim} strokeWidth="2.5" />
      <circle cx="20" cy="14" r="5.5" fill={fg} opacity="0.92" />
      <path d="M9 32 C10 24, 30 24, 31 32" fill={fg} opacity="0.88" />
      <text
        x="20"
        y="37"
        textAnchor="middle"
        fill={rim}
        fontSize="6"
        fontWeight="800"
      >
        {initials}
      </text>
    </svg>
  );
};

export const BallMiniIcon: React.FC<{ num: number; size?: number; dimmed?: boolean }> = ({
  num,
  size = 20,
  dimmed = false,
}) => {
  const colors: Record<number, string> = {
    1: '#f4b400',
    2: '#1554c0',
    3: '#d9281f',
    4: '#5e239d',
    5: '#ef6c00',
    6: '#137333',
    7: '#8b261d',
    8: '#14161a',
    9: '#f4b400',
    10: '#1554c0',
    11: '#d9281f',
    12: '#5e239d',
    13: '#ef6c00',
    14: '#137333',
    15: '#8b261d',
  };
  const isStripe = num >= 9;
  const col = colors[num] ?? '#c61c22';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      className={dimmed ? 'opacity-30' : 'opacity-100'}
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="11" fill={isStripe ? '#f5f1e6' : col} stroke="#0f172a" strokeWidth="1" />
      {isStripe && <rect x="2" y="6.5" width="20" height="11" rx="3" fill={col} />}
      <circle cx="12" cy="12" r="5.2" fill="#f8fafc" />
      <text
        x="12"
        y="14.6"
        textAnchor="middle"
        fill="#0f172a"
        fontSize="7.5"
        fontWeight="900"
        fontFamily="system-ui, sans-serif"
      >
        {num > 15 ? '' : num}
      </text>
    </svg>
  );
};
