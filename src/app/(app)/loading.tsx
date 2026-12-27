export default function Loading() {
  return (
    <div className="animate-pulse" aria-busy="true">
      <div className="mb-6 h-8 w-56 rounded-lg bg-line" />
      <div className="mb-5 grid grid-cols-2 gap-4 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <div key={i} className="h-24 rounded-xl border bg-card" />)}</div>
      <div className="h-96 rounded-xl border bg-card" />
    </div>
  );
}
