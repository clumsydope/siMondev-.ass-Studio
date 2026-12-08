import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="min-h-screen flex items-center justify-center bg-[var(--bg-workbench)] text-[var(--ink-primary)] p-6">
      <div className="max-w-md w-full border border-[var(--border-hairline)] bg-[var(--bg-panel)] p-6 space-y-4">
        <div className="text-[11px] font-mono uppercase tracking-[0.16em] text-[var(--ink-muted)]">
          404 · Route Not Found
        </div>
        <h1 className="text-lg font-semibold tracking-tight">ASS Studio Workbench</h1>
        <p className="text-xs text-[var(--ink-secondary)]">
          The requested path is not part of the active broadcast workbench.
        </p>
        <Link
          href="/"
          className="inline-flex items-center px-3 py-1.5 text-xs font-medium bg-[var(--accent-action)] text-[var(--accent-action-fg)] border border-[var(--border-strong)]"
        >
          Return to Workbench
        </Link>
      </div>
    </main>
  );
}
