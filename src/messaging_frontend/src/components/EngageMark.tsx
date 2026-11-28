export function EngageMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <rect width="64" height="64" rx="14" fill="#2563eb" />
      <path d="M22 17h20v6H28v7h12v5H28v7h14v6H22V17Z" fill="#ffffff" />
    </svg>
  );
}
