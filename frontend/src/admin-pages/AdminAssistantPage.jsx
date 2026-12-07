import { useCallback, useEffect, useState } from 'react';
import Loader from '../components/Loader';
import { CheckCircleIcon, ListIcon, SearchIcon } from './AdminIcons';
import { assistantAdminApi } from '../admin-api';
import {
  LIMIT_ERROR,
  formatCost,
  formatLastAsked,
  parseLimit,
  studentTypeLabel,
} from '../admin/assistant';
import { AdminStats } from '../admin/ListParts';

function Stats({ summary }) {
  const stats = [
    {
      key: 'asked',
      icon: <ListIcon />,
      tone: 'info',
      label: 'Asked today',
      value: String(summary.today_asked),
      hint: 'Questions from students',
    },
    {
      key: 'unanswered',
      icon: <SearchIcon />,
      tone: 'warn',
      label: 'Unanswered today',
      value: String(summary.today_unanswered),
      hint: 'No verified answer yet',
    },
    {
      key: 'cost',
      icon: <CheckCircleIcon />,
      tone: 'good',
      label: 'Estimated cost',
      value: formatCost(summary.estimated_cost_cad),
      hint: 'A rough guess, not a bill',
    },
    {
      key: 'limit',
      icon: <ListIcon />,
      tone: 'info',
      label: 'Daily limit',
      value: String(summary.daily_limit),
      hint: 'Questions per student a day',
    },
  ];
  return (
    <AdminStats stats={stats} />
  );
}

function LimitForm({ limit, onSaved }) {
  const [text, setText] = useState(String(limit));
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  const [saving, setSaving] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setSaved('');
    const value = parseLimit(text);
    if (value === null) {
      setError(LIMIT_ERROR);
      return;
    }
    setError('');
    setSaving(true);
    try {
      await assistantAdminApi.setDailyLimit(value);
      setSaved(`Daily limit saved: ${value} questions a day.`);
      onSaved();
    } catch (caught) {
      setError(caught.message || 'Could not save the limit.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="admin-card" onSubmit={handleSubmit} noValidate>
      <label className="admin-filter">
        Daily question limit
        <input
          className="admin-select"
          inputMode="numeric"
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
      </label>
      <p className="admin-muted">
        Each student can ask this many questions a day. A new limit applies straight away.
      </p>
      <button type="submit" className="admin-btn" disabled={saving}>
        Save limit
      </button>
      {error && <p role="alert">{error}</p>}
      {saved && <p role="status">{saved}</p>}
    </form>
  );
}

function QuestionRow({ row, onToggle, busy }) {
  const action = row.is_addressed ? 'Undo' : 'Mark addressed';
  return (
    <tr>
      <td>
        <span className="admin-name">{row.question_text}</span>
      </td>
      <td>{studentTypeLabel(row.student_type)}</td>
      <td>{row.occurrence_count}</td>
      <td>{formatLastAsked(row.last_asked_at)}</td>
      <td>
        {row.is_addressed && <span className="admin-pill admin-pill--on">Addressed</span>}{' '}
        <button
          type="button"
          className="admin-btn admin-btn--light"
          aria-label={`${action}: ${row.question_text}`}
          disabled={busy}
          onClick={() => onToggle(row)}
        >
          {action}
        </button>
      </td>
    </tr>
  );
}

/** #52b (A7): what students asked that the assistant could not answer, and the daily limit. */
function LoadError({ onRetry }) {
  return (
    <div className="admin-error">
      <p role="alert">Could not load the assistant monitor.</p>
      <button type="button" className="admin-btn admin-btn--light" onClick={onRetry}>
        Retry
      </button>
    </div>
  );
}

function UnansweredQuestions({ rows, showAddressed, onShowAddressed, rowError, busyId, onToggle }) {
  return (
    <>
      <div className="admin-toolbar admin-toolbar--wrap">
        <h2>Questions with no verified answer</h2>
        <label className="admin-filter">
          <input
            type="checkbox"
            checked={showAddressed}
            onChange={(event) => onShowAddressed(event.target.checked)}
          />
          Show addressed
        </label>
      </div>
      {rowError && <p role="alert">{rowError}</p>}

      <div className="admin-card">
        <table className="admin-table">
          <thead>
            <tr>
              <th>Question</th>
              <th>Student type</th>
              <th>Times asked</th>
              <th>Last asked</th>
              <th>
                <span className="visually-hidden">Action</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <QuestionRow key={row.id} row={row} busy={busyId === row.id} onToggle={onToggle} />
            ))}
          </tbody>
        </table>
        {rows.length === 0 && (
          <p className="admin-empty">No unanswered questions. Students are getting verified answers.</p>
        )}
      </div>
    </>
  );
}

export default function AdminAssistantPage() {
  const [summary, setSummary] = useState(null);
  const [rows, setRows] = useState([]);
  const [showAddressed, setShowAddressed] = useState(false);
  const [status, setStatus] = useState('loading');
  const [busyId, setBusyId] = useState(null);
  const [rowError, setRowError] = useState('');

  const load = useCallback(() => {
    let cancelled = false;
    Promise.all([assistantAdminApi.getSummary(), assistantAdminApi.listUnanswered(showAddressed)])
      .then(([nextSummary, nextRows]) => {
        if (cancelled) return;
        setSummary(nextSummary);
        setRows(nextRows);
        setStatus('ready');
      })
      .catch(() => {
        if (!cancelled) setStatus('error');
      });
    return () => {
      cancelled = true;
    };
  }, [showAddressed]);

  useEffect(load, [load]);

  function retry() {
    setStatus('loading');
    load();
  }

  async function refreshSummary() {
    setSummary(await assistantAdminApi.getSummary());
  }

  async function handleToggle(row) {
    setBusyId(row.id);
    setRowError('');
    try {
      const updated = await assistantAdminApi.setAddressed(row.id, !row.is_addressed);
      setRows((current) =>
        showAddressed
          ? current.map((item) => (item.id === row.id ? updated : item))
          : current.filter((item) => item.id !== row.id),
      );
      await refreshSummary();
    } catch (caught) {
      setRowError(caught.message || 'Could not update the question.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div>
      <div className="admin-heading">
        <h1>Assistant</h1>
        {status === 'ready' && <span className="admin-count">{rows.length} questions</span>}
      </div>

      {status === 'loading' && <Loader label="Loading the assistant monitor…" />}
      {status === 'error' && <LoadError onRetry={retry} />}

      {status === 'ready' && summary && (
        <>
          <Stats summary={summary} />
          <LimitForm limit={summary.daily_limit} onSaved={refreshSummary} />
          <UnansweredQuestions
            rows={rows}
            showAddressed={showAddressed}
            onShowAddressed={setShowAddressed}
            rowError={rowError}
            busyId={busyId}
            onToggle={handleToggle}
          />
        </>
      )}
    </div>
  );
}
