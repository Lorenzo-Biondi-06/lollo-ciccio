import type { MouseEvent } from 'react';

const URL_REGEX = /(https?:\/\/[^\s<>"')]+)/g;
const IG_RESERVED_PATHS = new Set([
  'p',
  'reel',
  'reels',
  'stories',
  'explore',
  'accounts',
  'direct',
  'tv',
  'ar',
]);

function extractInstagramUsername(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    if (host !== 'instagram.com' && host !== 'www.instagram.com' && host !== 'm.instagram.com') {
      return null;
    }
    const segment = parsed.pathname.split('/').filter(Boolean)[0];
    if (!segment || IG_RESERVED_PATHS.has(segment.toLowerCase())) {
      return null;
    }
    return segment;
  } catch {
    return null;
  }
}

function isMobileDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
}

/**
 * Renders plain text with clickable URLs.
 * Instagram profile links attempt to open directly in the native Instagram app on mobile devices.
 */
export function LinkifiedText({ text }: { text: string }) {
  const parts = text.split(URL_REGEX);

  const handleLinkClick = (e: MouseEvent<HTMLAnchorElement>, url: string, igUsername: string | null) => {
    if (!igUsername || !isMobileDevice()) return;

    e.preventDefault();
    const deepLink = `instagram://user?username=${encodeURIComponent(igUsername)}`;
    window.location.href = deepLink;

    window.setTimeout(() => {
      if (typeof document !== 'undefined' && !document.hidden) {
        window.open(url, '_blank', 'noopener,noreferrer');
      }
    }, 650);
  };

  return (
    <>
      {parts.map((part, idx) => {
        if (!/^https?:\/\//i.test(part)) {
          return <span key={idx}>{part}</span>;
        }
        const igUsername = extractInstagramUsername(part);
        return (
          <a
            key={idx}
            href={part}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => handleLinkClick(e, part, igUsername)}
            className="underline underline-offset-2 font-medium break-all transition-opacity hover:opacity-80"
            style={{ color: 'var(--accent)' }}
          >
            {part}
          </a>
        );
      })}
    </>
  );
}
