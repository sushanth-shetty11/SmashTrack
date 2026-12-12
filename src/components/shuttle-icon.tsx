/** A badminton shuttlecock: cork base and a feathered skirt. Inherits colour from `currentColor`. */
export default function ShuttleIcon({ size = 20, className }: { size?: number; className?: string }) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      fill="none"
      height={size}
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={1.8}
      viewBox="0 0 24 24"
      width={size}
    >
      <circle cx="12" cy="19" r="2.6" fill="currentColor" stroke="none" />
      <path d="M9.6 17.2 5.5 4.5M14.4 17.2 18.5 4.5M12 16.4V3.5" />
      <path d="M4.6 6.5c4.8-2.6 10-2.6 14.8 0" />
      <path d="M7.4 12.2c3-1.4 6.2-1.4 9.2 0" />
    </svg>
  );
}
