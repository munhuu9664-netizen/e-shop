export default function Loading() {
  return (
    <main className="mx-auto w-full max-w-7xl animate-pulse space-y-6 px-6 py-12" aria-busy="true" aria-label="Ачаалж байна">
      <div className="h-10 w-64 rounded-full bg-muted" />
      <div className="grid grid-cols-4 gap-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="h-28 rounded-2xl bg-muted" />
        ))}
      </div>
      <div className="h-72 rounded-2xl bg-muted" />
    </main>
  );
}
