import { Crown } from 'lucide-react';
import { getReferentInitials } from '../../lib/avatar';

export function ReferentAvatar({
  name,
  color,
  avatarUrl,
  hasCrown = false,
  sizeClass = 'h-10 w-10',
  textClass = 'text-[13px]',
  className = '',
}: {
  name: string;
  color?: string | null;
  avatarUrl?: string | null;
  hasCrown?: boolean;
  sizeClass?: string;
  textClass?: string;
  className?: string;
}) {
  const avatarNode = avatarUrl ? (
    <img
      src={avatarUrl}
      alt={name}
      className={`${sizeClass} shrink-0 rounded-full object-cover ${hasCrown ? '' : className}`}
      style={{ backgroundColor: color || '#34C759' }}
    />
  ) : (
    <span
      className={`flex ${sizeClass} shrink-0 items-center justify-center rounded-full ${textClass} font-bold text-white ${hasCrown ? '' : className}`}
      style={{ backgroundColor: color || '#34C759' }}
    >
      {getReferentInitials(name)}
    </span>
  );

  if (!hasCrown) return avatarNode;

  return (
    <span className={`relative inline-flex shrink-0 ${className}`}>
      {avatarNode}
      <span
        title="Più primi posti in classifica"
        aria-label="Più primi posti in classifica"
        className="absolute -top-1.5 -left-1.5 flex h-4.5 w-4.5 items-center justify-center rounded-full shadow-sm"
        style={{
          backgroundColor: '#FF9500',
          color: '#FFFFFF',
          transform: 'rotate(-16deg)',
          border: '1.5px solid var(--bg-surface)',
        }}
      >
        <Crown className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
      </span>
    </span>
  );
}
