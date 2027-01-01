interface AvatarProps {
  size?: number;
  className?: string;
  busy?: boolean;
}

// BuddyBot, the same robot that greets visitors on the ProDo site.
export function Avatar({ size = 40, className = '', busy = false }: AvatarProps) {
  return (
    <div className={`relative flex-none ${className}`} style={{ width: size, height: size }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/buddybot.svg"
        alt=""
        width={size}
        height={size}
        draggable={false}
        className={busy ? 'animate-bob' : ''}
      />
      {busy && (
        <span className="absolute -right-0.5 -top-0.5 flex h-2.5 w-2.5" aria-hidden="true">
          <span className="absolute inset-0 animate-ping rounded-full bg-primary opacity-70" />
          <span className="h-full w-full rounded-full bg-primary" />
        </span>
      )}
    </div>
  );
}
