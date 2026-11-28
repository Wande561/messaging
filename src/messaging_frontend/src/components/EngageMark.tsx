export function EngageMark({ className }: { className?: string }) {
  return (
    <span className={`engage-mark-art ${className ?? ""}`} aria-hidden="true">
      <img src="/engage-lettermark.jpg" alt="" />
    </span>
  );
}
