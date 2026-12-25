import { useId } from 'react';
import type { ValueDraft } from './form-values';

export function ValueField({ label, value, onChange }: {
  label: string; value: ValueDraft; onChange(value: ValueDraft): void;
}) {
  const id = useId();
  return (
    <div className="field-control">
      <div className="value-heading">
        <label htmlFor={id}>{label}</label>
        <select aria-label={`Format for ${label.toLowerCase()}`} value={value.format}
          onChange={(event) => onChange({ ...value, format: event.target.value === 'json' ? 'json' : 'text' })}>
          <option value="text">Text</option>
          <option value="json">JSON</option>
        </select>
      </div>
      <textarea id={id} required rows={2} value={value.text}
        onChange={(event) => onChange({ ...value, text: event.target.value })} />
    </div>
  );
}
