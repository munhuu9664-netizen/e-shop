export default function Loading() {
  return (
    <div className="animate-pulse space-y-6" aria-busy="true" aria-label="Ачаалж байна">
      <div className="h-10 w-72 rounded-full bg-muted" />
      <div className="h-4 w-48 rounded-full bg-muted" />
      <div className="grid gap-6 md:grid-cols-2">
        <div className="h-48 rounded-2xl bg-muted" />
        <div className="h-48 rounded-2xl bg-muted" />
      </div>
    </div>
  );
}
