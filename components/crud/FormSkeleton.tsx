export function FormSkeleton() {
  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <div className="h-4 w-32 animate-pulse rounded bg-surface-alt" />
      <div className="h-7 w-56 animate-pulse rounded bg-surface-alt" />
      <div className="card h-96 animate-pulse" />
    </div>
  );
}
