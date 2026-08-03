export function SafeZoneIcon({
  className,
  title = "Safe zone",
}: {
  className?: string;
  title?: string;
}) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden={title ? undefined : true}
      role="img"
    >
      {title ? <title>{title}</title> : null}
      <path
        d="M12 2.5l2.2 4.46 4.92.72-3.56 3.47.84 4.9L12 13.9l-4.4 2.15.84-4.9L4.88 7.68l4.92-.72L12 2.5z"
        fill="currentColor"
        fillOpacity="0.22"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="11.2" r="2.1" fill="currentColor" />
    </svg>
  );
}
