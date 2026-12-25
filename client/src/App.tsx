import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { ConnectionStatus } from './ConnectionStatus';
import { useDraftGuard } from './useDraftGuard';
import { ManualSaveContext } from './useSave';
import { Demo } from './Demo';
import { Icon } from './Icon';
import { Welcome } from './Welcome';
import { ReportForm } from './ReportForm';
import { Review } from './Review';
import { SavedHistory } from './SavedHistory';
import { RunForm } from './RunForm';
import { errorMessage, getReport, getVerification, listReports } from './report-api';

type Resource<T> =
  | { status: 'loading' }
  | { status: 'ready'; data: T; version: number; refreshError?: string }
  | { status: 'error'; message: string };

function useResource<T>(load: (signal: AbortSignal) => Promise<T>, paused = false) {
  const [state, setState] = useState<Resource<T>>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (paused) return;
    const controller = new AbortController();
    load(controller.signal).then(
      (data) => {
        if (controller.signal.aborted) return;
        setState(previous => ({
          status: 'ready', data, version: previous.status === 'ready' ? previous.version + 1 : 1,
        }));
      },
      (error) => {
        if (controller.signal.aborted) return;
        const message = errorMessage(error);
        // A failed history refresh must never unmount an edited verification.
        setState(previous => previous.status === 'ready'
          ? { ...previous, refreshError: message }
          : { status: 'error', message });
      },
    );
    return () => controller.abort();
  }, [load, attempt, paused]);

  return { state, retry: () => {
    setState(previous => previous.status === 'ready' ? previous : { status: 'loading' });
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

function Home({ onExplore, disabled }: { onExplore(): void; disabled: boolean }) {
  const { state, retry } = useResource(listReports);
  return (
    <>
      <Welcome onExplore={onExplore} disabled={disabled} />
      <section className="panel" aria-labelledby="reports-heading">
        <div className="review-actions">
          <h2 tabIndex={-1} id="reports-heading">Saved reports</h2>
          <a className="primary-link" href="#/new"><Icon name="plus" />New report</a>
        </div>
        {state.status !== 'ready' ? <Loading state={state} retry={retry} />
          : <SavedHistory key={state.version} initial={state.data} />}
      </section>
    </>
  );
}

function ReportPage({ id, exploring, onEdit, onSaved }: {
  id: string; exploring: boolean; onEdit(): void; onSaved(id: string): void;
}) {
  const load = useCallback((signal: AbortSignal) => getReport(id, signal), [id]);
  // Returning from the demo revalidates history while the keyed form stays mounted.
  const { state, retry } = useResource(load, exploring);
  if (state.status !== 'ready') return <Loading state={state} retry={retry} />;
  const { report } = state.data;
  return (
    <>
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
        <h2>Saved verifications</h2>
        {state.refreshError && <div role="alert">
          History may be out of date. {state.refreshError}
          <button type="button" onClick={retry}>Refresh history</button>
        </div>}
        <SavedHistory key={state.version} initial={state.data} />
      </section>
      <RunForm key={id} report={report} onEdit={onEdit} onSaved={onSaved} />
    </>
  );
}

function VerificationPage({ id }: { id: string }) {
  const load = useCallback((signal: AbortSignal) => getVerification(id, signal), [id]);
  const { state, retry } = useResource(load);
  return state.status === 'ready'
    ? <Review verification={state.data.verification} />
    : <Loading state={state} retry={retry} />;
}

export function App() {
  const [path, setPath] = useState(() => window.location.hash.slice(1) || '/');
  const { edit, clear, canLeave, guardClick } = useDraftGuard();
  function saved(next: string) {
    clear();
    window.location.hash = next;
  }
  const [manualSaving, setManualSaving] = useState(false);
  const [exploring, setExploring] = useState(false);
  const [showReports, setShowReports] = useState(false);
  const [motion, setMotion] = useState(() => !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  const ready = useRef<(() => void) | null>(null);
  const previewReady = useCallback(() => ready.current?.(), []);

  function switchDemo(open: boolean) {
    if (!motion || !document.startViewTransition || path !== '/') {
      setExploring(open);
      return;
    }
    const origin = window.location.hash;
    document.startViewTransition(async () => {
      if (origin !== window.location.hash) return;
      // Capture the populated review when the API is fast. Never hold up
      // navigation for a slow response or start a second request for motion.
      const painted = open && new Promise<void>(resolve => {
        const timer = window.setTimeout(resolve, 180);
        ready.current = () => { window.clearTimeout(timer); resolve(); };
      });
      flushSync(() => {
        setShowReports(false);
        setExploring(open);
      });
      if (painted) await painted;
      ready.current = null;
    });
  }

  useLayoutEffect(() => {
    if (showReports && path === '/' && !exploring) {
      const heading = document.getElementById('reports-heading');
      heading?.focus({preventScroll:true});
      heading?.scrollIntoView?.({block:'start'});
    } else document.documentElement.scrollTop = 0;
  }, [exploring, path, showReports]);
  const [demoReports, setDemoReports] = useState<Map<string, string>>(() => new Map());
  useEffect(() => {
    const update = () => {
      const next = window.location.hash.slice(1) || '/';
      // Browser Back/Forward can change a hash without a sidebar click.
      if (next !== path && !canLeave()) {
        window.history.replaceState(window.history.state, '', '#' + path);
        return;
      }
      setExploring(false);
      setPath(next);
    };
    window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, [path, canLeave]);

  const report = /^\/reports\/([a-f0-9]{24})$/i.exec(path)?.[1];
  const verification = /^\/verifications\/([a-f0-9]{24})$/i.exec(path)?.[1];
  let page;
  if (path === '/new') page = <ReportForm onEdit={edit} onCreated={id => saved(`/reports/${id}`)} />;
  else if (report) page = <ReportPage key={report} id={report} exploring={exploring} onEdit={edit}
    onSaved={id => saved(`/verifications/${id}`)} />;
  else if (verification) page = <VerificationPage key={verification} id={verification} />;
  else if (path === '/') page = <Home onExplore={() => switchDemo(true)} disabled={manualSaving} />;
  else page = <section className="panel"><h1>Page not found</h1><a href="#/">Return to reports</a></section>;

  return (
    <div className="workspace" data-motion={motion}>
      <nav className="rail" aria-label="Workspace" onClickCapture={event => guardClick(event, path)}>
        <a href="#/" className="logo" aria-label="Verity home" onClick={(event) => {
          if (exploring && path === '/') {
            event.preventDefault();
            switchDemo(false);
            return;
          }
          setExploring(false);
          setShowReports(false);
          document.documentElement.scrollTop = 0;
        }}><span /></a>
        <button type="button" aria-label={exploring ? 'Return to workspace' : path === '/' ? 'Open demo' : 'Explore demo'}
          aria-pressed={exploring} disabled={manualSaving} onClick={() => switchDemo(!exploring)}><Icon name="grid" /></button>
        <a href="#/" aria-label="Reports" onClick={() => {
          setExploring(false);
          setShowReports(true);
          if (path === '/' && !exploring) document.getElementById('reports-heading')?.scrollIntoView?.();
        }}
          aria-current={!exploring && path === '/' ? 'page' : undefined}><Icon name="reports" /></a>
        {(path !== '/' || exploring) && <a href="#/new" aria-label="New report" onClick={() => setExploring(false)}
          aria-current={!exploring && path === '/new' ? 'page' : undefined}><Icon name="plus" /></a>}
        <span className="vertical" aria-hidden="true">Verity</span>
      </nav>
      <div className="layout">
        <main className="main-content">
          {/* Keep both kinds of manual draft mounted. Refresh the list on return. */}
          <div className="workspace-page" hidden={exploring}>
            <ManualSaveContext.Provider value={setManualSaving}>
              {(!exploring || report || path === '/new') && page}
            </ManualSaveContext.Provider>
          </div>
          {exploring && <Demo reports={demoReports}
            onReport={(date, id) => setDemoReports((current) => new Map(current).set(date, id))}
            onPreviewReady={previewReady} onClose={() => switchDemo(false)} />}
        </main>
        <footer>
          <ConnectionStatus />
          <button className="quiet" aria-pressed={motion} onClick={() => setMotion(!motion)}>
            <Icon name="motion" />Motion {motion ? 'on' : 'off'}
          </button>
        </footer>
      </div>
    </div>
  );
}
