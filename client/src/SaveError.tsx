import { errorMessage, UnknownSaveError } from './report-api';

export function SaveError({ error, reportId }: { error: unknown; reportId?: string }) {
  if (!error) return null;
  return (
    <div role="alert" className="callout error">
      {errorMessage(error)}
      {error instanceof UnknownSaveError && <p>
        <a href={reportId ? `#/reports/${reportId}` : '#/'} target="_blank" rel="noopener">
          Check saved {reportId ? 'verifications' : 'reports'} in a new tab
        </a>
      </p>}
    </div>
  );
}

export function SaveConfirmation({ receipt }: {
  receipt: { href: string; saving: boolean; retry(): void } | null;
}) {
  if (!receipt) return null;
  if (receipt.saving) return <p role="status">Confirming save…</p>;
  return <div role="alert" className="callout error">
    Confirmation failed. Your record is saved.{' '}
    <a href={receipt.href} target="_blank" rel="noopener">Open saved record</a>{' '}
    <button type="button" onClick={receipt.retry}>Retry confirmation</button>
  </div>;
}
