import { getReferentInitials } from '../../lib/avatar';

export function ReferentAvatar({
  name,
  color,
  avatarUrl,
  sizeClass = 'h-10 w-10',
  textClass = 'text-[13px]',
  className = '',
}: {
  name: string;
  color?: string | null;
  avatarUrl?: string | null;
  sizeClass?: string;
  textClass?: string;
  className?: string;
}) {
  if (avatarUrl) {
    return (
      <img
        src={avatarUrl}
        alt={name}
        className={`${sizeClass} shrink-0 rounded-full object-cover ${className}`}
        style={{ backgroundColor: color || '#34C759' }}
      />
    );
  }

  return (
    <span
      className={`flex ${sizeClass} shrink-0 items-center justify-center rounded-full ${textClass} font-bold text-white ${className}`}
      style={{ backgroundColor: color || '#34C759' }}
    >
      {getReferentInitials(name)}
    </span>
  );
}
