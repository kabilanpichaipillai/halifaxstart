import { PlusIcon } from './AdminIcons';
import { DEADLINE_TYPES, MAX_DOCUMENTS, MAX_LINKS, PRIORITY_GROUPS } from '../admin-api';
import { SchoolChecks, toggle } from '../admin/FormParts';

/*
 * #180: the sections of the task editor (AdminTaskFormPage), one component each, so the page stays a
 * short list of them. Each gets the form's values, setField(name, value) and the field errors.
 */

function SlugField({ isNew, task, form, setField, errors }) {
  if (!isNew) {
    return (
      <p className="admin-hint">
        Slug: <code>{task.slug}</code> (can&apos;t be changed)
      </p>
    );
  }
  return (
    <>
      <label>
        Slug (optional)
        <input value={form.slug} onChange={(e) => setField('slug', e.target.value)} />
        {errors.slug && <span role="alert">{errors.slug}</span>}
      </label>
      <span className="admin-hint">
        A short code name. Made from the title if you leave it empty, and it can&apos;t be changed later.
      </span>
    </>
  );
}

function TextFields({ form, setField, errors }) {
  return (
    <>
      <label>
        Title
        <input value={form.title} onChange={(e) => setField('title', e.target.value)} />
        {errors.title && <span role="alert">{errors.title}</span>}
      </label>

      <label>
        Short description
        <input
          value={form.short_description}
          onChange={(e) => setField('short_description', e.target.value)}
        />
        {errors.short_description && <span role="alert">{errors.short_description}</span>}
      </label>

      <label>
        Full description (Markdown)
        <textarea
          rows={6}
          value={form.full_description}
          onChange={(e) => setField('full_description', e.target.value)}
        />
      </label>
    </>
  );
}

function GroupingFields({ form, setField, errors, categoryChoices }) {
  return (
    <div className="admin-form__row">
      <label>
        Category
        <select value={form.category} onChange={(e) => setField('category', e.target.value)}>
          <option value="">Choose a category</option>
          {categoryChoices.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </select>
        {errors.category && <span role="alert">{errors.category}</span>}
      </label>
      <label>
        Checklist group
        <select
          value={form.priority_group}
          onChange={(e) => setField('priority_group', e.target.value)}
        >
          <option value="">Choose a group</option>
          {PRIORITY_GROUPS.map((g) => (
            <option key={g.value} value={g.value}>
              {g.label}
            </option>
          ))}
        </select>
        {errors.priority_group && <span role="alert">{errors.priority_group}</span>}
      </label>
    </div>
  );
}

function TimeAndFlags({ form, setField, errors }) {
  return (
    <>
      <label>
        Estimated time (minutes)
        <input
          type="number"
          min="1"
          value={form.estimated_time_minutes}
          onChange={(e) => setField('estimated_time_minutes', e.target.value)}
        />
        {errors.estimated_time_minutes && <span role="alert">{errors.estimated_time_minutes}</span>}
      </label>

      <label className="admin-form__check">
        <input
          type="checkbox"
          checked={form.is_international_only}
          onChange={(e) => setField('is_international_only', e.target.checked)}
        />
        Only for international students
      </label>
      <label className="admin-form__check">
        <input
          type="checkbox"
          checked={form.is_application}
          onChange={(e) => setField('is_application', e.target.checked)}
        />
        Application task (students can mark it Applied)
      </label>
    </>
  );
}

function PlaceField({ form, setField, placeChoices }) {
  return (
    <div className="admin-field">
      <label htmlFor="task-place">Place</label>
      <select
        id="task-place"
        value={form.place_id ?? ''}
        onChange={(e) => setField('place_id', e.target.value === '' ? null : Number(e.target.value))}
      >
        <option value="">No place</option>
        {placeChoices.map((p) => (
          <option key={p.id} value={p.id}>
            {p.is_active ? p.name : `${p.name} (turned off)`}
          </option>
        ))}
      </select>
      <span className="admin-hint">Where students go for this task. The address and hours come from the place.</span>
    </div>
  );
}

export function BasicsSection(props) {
  return (
    <>
      <h2 className="admin-panel__title">Basics</h2>
      <SlugField {...props} />
      <TextFields {...props} />
      <GroupingFields {...props} />
      <TimeAndFlags {...props} />
      <PlaceField {...props} />
    </>
  );
}

export function WhoSeesItSection({ form, setField, schoolChoices, otherTasks }) {
  return (
    <>
      <h2 className="admin-panel__title">Who sees it</h2>
      <SchoolChecks
        schools={schoolChoices}
        selected={form.school_ids}
        onChange={(ids) => setField('school_ids', ids)}
        hint="Leave all unticked to show the task to every school."
      />

      <fieldset className="admin-checks admin-checks--scroll">
        <legend>Must be finished first</legend>
        <span className="admin-hint">
          Students can&apos;t finish this task until these are done. A loop is refused.
        </span>
        {otherTasks.length === 0 && <span className="admin-hint">There are no other tasks yet.</span>}
        {otherTasks.map((t) => (
          <label key={t.id} className="admin-form__check">
            <input
              type="checkbox"
              checked={form.prerequisite_ids.includes(t.id)}
              onChange={() => setField('prerequisite_ids', toggle(form.prerequisite_ids, t.id))}
            />
            {t.title}
          </label>
        ))}
      </fieldset>
    </>
  );
}

export function DeadlineSection({ form, setField, errors }) {
  return (
    <>
      <h2 className="admin-panel__title">Deadline</h2>
      <div className="admin-form__row">
        <label>
          Deadline
          <select value={form.deadline_type} onChange={(e) => setField('deadline_type', e.target.value)}>
            {DEADLINE_TYPES.map((d) => (
              <option key={d.value} value={d.value}>
                {d.label}
              </option>
            ))}
          </select>
        </label>
        {form.deadline_type === 'arrival_relative' && (
          <label>
            Days from arrival
            <input
              type="number"
              value={form.deadline_days_offset}
              onChange={(e) => setField('deadline_days_offset', e.target.value)}
            />
          </label>
        )}
        {form.deadline_type === 'fixed_date' && (
          <label>
            Deadline date
            <input
              type="date"
              value={form.fixed_deadline_date}
              onChange={(e) => setField('fixed_deadline_date', e.target.value)}
            />
          </label>
        )}
      </div>
      {errors.deadline && <span role="alert">{errors.deadline}</span>}
    </>
  );
}

function LinkRows({ form, setField, setLink }) {
  return form.links.map((link, index) => (
    <div className="admin-link-row" key={index}>
      <label>
        {`Link ${index + 1} label`}
        <input value={link.label} onChange={(e) => setLink(index, 'label', e.target.value)} />
      </label>
      <label>
        {`Link ${index + 1} address`}
        <input value={link.url} onChange={(e) => setLink(index, 'url', e.target.value)} />
      </label>
      <button
        type="button"
        className="admin-btn admin-btn--light"
        onClick={() => setField('links', form.links.filter((_, i) => i !== index))}
      >
        {`Remove link ${index + 1}`}
      </button>
    </div>
  ));
}

export function DocumentsSection({ form, setField, errors, setLink }) {
  return (
    <>
      <h2 className="admin-panel__title">Documents and links</h2>
      <label>
        Required documents (one per line, up to {MAX_DOCUMENTS})
        <textarea rows={4} value={form.documents} onChange={(e) => setField('documents', e.target.value)} />
        {errors.documents && <span role="alert">{errors.documents}</span>}
      </label>

      <fieldset className="admin-checks">
        <legend>Official links (up to {MAX_LINKS})</legend>
        <LinkRows form={form} setField={setField} setLink={setLink} />
        <button
          type="button"
          className="admin-btn admin-btn--light"
          disabled={form.links.length >= MAX_LINKS}
          onClick={() => setField('links', [...form.links, { label: '', url: '' }])}
        >
          <PlusIcon />
          Add link
        </button>
        {errors.links && <span role="alert">{errors.links}</span>}
      </fieldset>

      <label>
        Source page (address)
        <input value={form.source_url} onChange={(e) => setField('source_url', e.target.value)} />
        {errors.source_url && <span role="alert">{errors.source_url}</span>}
      </label>
    </>
  );
}

// Turning a task on or off, or marking it checked, saves straight away; the form is untouched.
export function TaskStatusPanel({ task, status, onToggle, onVerify, formatDate }) {
  return (
    <section className="admin-form admin-panel" aria-label="Status">
      <h2 className="admin-panel__title">Status</h2>
      <p>
        {task.is_active
          ? 'This task is active: students can see it.'
          : 'This task is turned off: students can not see it.'}
      </p>
      <p>
        {task.last_verified_at
          ? `Last verified on ${formatDate(task.last_verified_at)}.`
          : 'Not verified yet. Check it against its source, then mark it verified.'}
      </p>
      <div className="admin-form__actions">
        <button type="button" className="admin-btn admin-btn--light" disabled={status.busy} onClick={onToggle}>
          {task.is_active ? 'Turn off' : 'Turn on'}
        </button>
        <button type="button" className="admin-btn admin-btn--light" disabled={status.busy} onClick={onVerify}>
          Mark as verified
        </button>
      </div>
      {status.error && <p role="alert">{status.error}</p>}
    </section>
  );
}
