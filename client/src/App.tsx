import { useCallback, useEffect, useState } from 'react';
import { ConnectionStatus } from './ConnectionStatus';
import { Icon } from './Icon';
import { ReportForm } from './ReportForm';
import { acknowledge, type SaveKind, errorMessage, getReport, listReports } from './report-api';

type Resource<T> =
  | { status: 'loading' }
  | { status: 'ready'; data: T }
  | { status: 'error'; message: string };

function useResource<T>(load: (signal: AbortSignal) => Promise<T>) {
  const [state, setState] = useState<Resource<T>>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal).then(
      (data) => { if (!controller.signal.aborted) setState({ status: 'ready', data }); },
      (error) => { if (!controller.signal.aborted) setState({ status: 'error', message: errorMessage(error) }); },
    );
    return () => controller.abort();
  }, [load, attempt]);

  return { state, retry: () => {
    setState({ status: 'loading' });
    setAttempt((value) => value + 1);
  } };
}

function Loading({ state, retry }: { state: Resource<unknown>; retry(): void }) {
  if (state.status === 'error') return <div className="panel">
    <p role="alert" className="callout error">{state.message}</p>
    <button type="button" onClick={retry}>Retry loading</button>
  </div>;
  return <p className="panel" role="status">Loading…</p>;
}

function PendingSave({ kind, id }: { kind: SaveKind; id: string }) {
  const [state, setState] = useState<'pending' | 'sending' | 'confirmed' | 'error'>('pending');
  async function confirm() {
    setState('sending');
    try {
      await acknowledge(kind, id);
      setState('confirmed');
    } catch {
      setState('error');
    }
  }
  if (state === 'confirmed') return <span role="status">Save confirmed</span>;
  return <div className="callout">
    {state === 'error' ? 'Confirmation failed. Your save is still here.' : 'Saved, awaiting confirmation.'}
    {' '}Confirm before saving a separate copy with identical inputs.
    <button type="button" disabled={state === 'sending'} onClick={() => void confirm()}>Confirm save</button>
  </div>;
}

function Home() {
  const { state, retry } = useResource(listReports);
  return (
    <>
      <h1>Verity</h1>
      <section className="panel" aria-labelledby="reports-heading">
        <div className="review-actions">
          <h2 tabIndex={-1} id="reports-heading">Saved reports</h2>
          <a className="primary-link" href="#/new"><Icon name="plus" />New report</a>
        </div>
        {state.status !== 'ready' ? <Loading state={state} retry={retry} /> : (
          state.data.reports.length === 0 ? <p className="muted">No reports yet. Create a report to record your first comparison.</p> :
            <ul className="link-list">{state.data.reports.map((report) => (
              <li key={report.id}><a href={`#/reports/${report.id}`}>{report.title}</a>
                <span className="muted">{report.project} · <time dateTime={report.createdAt}>{new Date(report.createdAt).toLocaleString()}</time></span>
                {report.pending && <PendingSave kind="reports" id={report.id} />}</li>
            ))}</ul>
        )}
      </section>
    </>
  );
}

function ReportPage({ id }: { id: string }) {
  const load = useCallback((signal: AbortSignal) => getReport(id, signal), [id]);
  const { state, retry } = useResource(load);
  if (state.status !== 'ready') return <Loading state={state} retry={retry} />;
  const { report, verifications } = state.data;
  return (
    <section className="panel">
      <h1>{report.title}</h1>
      <p className="muted">{report.project}</p>
      <p>{report.observedProblem}</p>
      {'issueUrl' in report && report.issueUrl && /^https?:\/\//i.test(report.issueUrl) &&
        <a href={report.issueUrl}>Original issue</a>}
      <details>
        <summary>Reproduction recipe</summary>
        {report.prerequisites && <p>{report.prerequisites}</p>}
        <ol>{report.steps.map((step, index) => <li key={index}>{step}</li>)}</ol>
      </details>
      <h2>Required scenarios</h2>
      {report.scenarios.map(scenario => (
        <article className="scenario-details" key={scenario.id}>
          <h3>{scenario.id} · {scenario.label}{scenario.id === report.targetId && ' · Target'}</h3>
          <p>{scenario.assertionMode === 'exact' ? 'Exact value' : 'Contributor judgment'}</p>
          <dl>
            <dt>Input</dt><dd><pre>{JSON.stringify(scenario.input, null, 2)}</pre></dd>
            <dt>Expected output</dt><dd><pre>{JSON.stringify(scenario.expected, null, 2)}</pre></dd>
          </dl>
        </article>
      ))}
      <h2>Saved verifications</h2>
      <p className="muted">{verifications.length} saved</p>
      <a href="#/">Back to reports</a>
    </section>
  );
}

export function App() {
  const [path, setPath] = useState(() => window.location.hash.slice(1) || '/');
  useEffect(() => {
    const update = () => {
      setPath(window.location.hash.slice(1) || '/');
      document.documentElement.scrollTop = 0;
    };
    window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, []);

  const report = /^\/reports\/([a-f0-9]{24})$/i.exec(path)?.[1];
  let page;
  if (path === '/new') page = <ReportForm onCreated={(id) => { window.location.hash = `/reports/${id}`; }} />;
  else if (report) page = <ReportPage key={report} id={report} />;
  else if (path === '/') page = <Home />;
  else page = <section className="panel"><h1>Page not found</h1><a href="#/">Return to reports</a></section>;

  return (
    <div className="workspace">
      <nav className="rail" aria-label="Workspace">
        <a href="#/" className="logo" aria-label="Verity home"><span /></a>
        <a href="#/" aria-label="Reports" aria-current={path === '/' ? 'page' : undefined}><Icon name="reports" /></a>
        {path !== '/' && <a href="#/new" aria-label="New report" aria-current={path === '/new' ? 'page' : undefined}>
          <Icon name="plus" />
        </a>}
        <span className="vertical" aria-hidden="true">Verity</span>
      </nav>
      <div className="layout">
        <main className="main-content">{page}</main>
        <footer><ConnectionStatus /></footer>
      </div>
    </div>
  );
}
