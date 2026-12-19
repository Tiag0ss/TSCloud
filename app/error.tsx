"use client";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="flex min-h-full flex-col items-center justify-center gap-3">
      <p>Ocorreu um erro.</p>
      <button type="button" className="rounded-lg border px-3 py-1.5 text-sm" onClick={reset}>
        Tentar de novo
      </button>
    </div>
  );
}
