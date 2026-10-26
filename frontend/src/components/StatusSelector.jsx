import { STATUS_LABELS, STATUSES } from '../checklist/rules';

/**
 * #21 status selector (wireframe p. 23): Not started · In progress · Applied · Done, as one row of
 * buttons. Applied only appears on tasks that are applications. Radio buttons underneath, so arrow
 * keys move between them and screen readers say which one is chosen.
 */
export default function StatusSelector({ value, isApplication, onChange }) {
  const options = STATUSES.filter((status) => status !== 'applied' || isApplication);
  return (
    <fieldset className="status-selector">
      <legend className="visually-hidden">Status</legend>
      {options.map((status) => (
        <label
          key={status}
          className={
            status === value
              ? 'status-selector__option status-selector__option--selected'
              : 'status-selector__option'
          }
        >
          <input
            type="radio"
            className="status-selector__input"
            name="task-status"
            value={status}
            checked={status === value}
            onChange={() => onChange(status)}
          />
          {STATUS_LABELS[status]}
        </label>
      ))}
    </fieldset>
  );
}
