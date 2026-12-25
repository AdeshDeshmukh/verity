import { useCallback, useEffect, useRef, type MouseEvent } from 'react';

// Only track whether the current form was edited. Never persist its evidence.
export function useDraftGuard() {
  const dirty = useRef(false);
  const edit = () => { dirty.current = true; };
  const clear = () => { dirty.current = false; };
  const canLeave = useCallback(() => {
    if (!dirty.current) return true;
    if (!window.confirm('Leave this form and discard unsaved edits? If you started a save, check history before retrying.')) {
      return false;
    }
    dirty.current = false;
    return true;
  }, []);

  useEffect(() => {
    function warn(event: BeforeUnloadEvent) {
      if (!dirty.current) return;
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);

  // Intercept normal sidebar clicks before they change the URL or close the demo.
  function guardClick(event: MouseEvent, path: string) {
    if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target instanceof Element && event.target.closest('a');
    if (link && link.hash.slice(1) !== path && !canLeave()) {
      event.preventDefault();
      event.stopPropagation();
    }
  }
  return { edit, clear, canLeave, guardClick };
}
