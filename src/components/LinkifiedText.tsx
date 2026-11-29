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
 * On mobile, Instagram profile links use the native `instagram://user?username=...` scheme
 * so tapping them opens the Instagram app directly.
 */
export function LinkifiedText({ text }: { text: string }) {
  const parts = text.split(URL_REGEX);
  const mobile = isMobileDevice();

  return (
    <>
      {parts.map((part, idx) => {
        if (!/^https?:\/\//i.test(part)) {
          return <span key={idx}>{part}</span>;
        }
        const igUsername = extractInstagramUsername(part);
        const useNativeIg = Boolean(igUsername && mobile);
        const href = useNativeIg
          ? `instagram://user?username=${encodeURIComponent(igUsername!)}`
          : part;

        return (
          <a
            key={idx}
            href={href}
            {...(useNativeIg ? {} : { target: '_blank', rel: 'noopener noreferrer' })}
            className="underline underline-offset-2 font-medium break-all transition-opacity hover:opacity-80 cursor-pointer"
            style={{ color: 'var(--accent)' }}
          >
            {part}
          </a>
        );
      })}
    </>
  );
}
