import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Loader from '../components/Loader';
import { REPORT_TABS, reportsAdminApi } from '../admin-api';
import { handledOn, outcomeLabel, reasonLabel, reportAge } from '../admin/reports';
import { CONFLICT } from '../api/statusCodes';

// A5, #48/#112: the queue of student reports. Rows never name the student who reported.
const DONE = {
  resolve: 'Report resolved.',
  dismiss: 'Report dismissed.',
  hide: 'Item hidden: students no longer see this task.',
};
const ALREADY_HANDLED = 'Someone already handled this report.';
const ACTION_FAILED = "That didn't work. Please try again.";

const ACTION_BUTTONS = [
  { action: 'resolve', label: 'Resolve', tone: '' },
  { action: 'dismiss', label: 'Dismiss', tone: 'admin-btn--light' },
  // Hide turns the task off for every student, so it looks different from the other two.
  { action: 'hide', label: 'Hide item', tone: 'admin-btn--danger' },
];

function Actions({ report, busy, onAction }) {
  return (
    <span className="admin-report__actions">
      {ACTION_BUTTONS.map(({ action, label, tone }) => (
        <button
          key={action}
          type="button"
          className={`admin-btn admin-btn--small ${tone}`.trim()}
          disabled={busy}
          onClick={() => onAction(report, action)}
        >
          {label}
        </button>
      ))}
    </span>
  );
}

function Outcome({ report }) {
  return (
    <span>
      <span className="admin-pill">{outcomeLabel(report.action_taken)}</span>
      <span className="admin-sub">{report.handled_by_email}</span>
      {report.resolved_at && <span className="admin-sub">{handledOn(report.resolved_at)}</span>}
    </span>
  );
}

function ReportTabs({ tab, onChoose }) {
  return (
    <div className="admin-tabs" role="tablist" aria-label="Report status">
      {REPORT_TABS.map((item) => (
        <button
          key={item.value}
          type="button"
          role="tab"
          id={`report-tab-${item.value}`}
          aria-selected={tab === item.value}
          aria-controls="report-tab-panel"
          className="admin-tab"
          onClick={() => onChoose(item.value)}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}

function ReportRow({ report, tab, busy, onAction }) {
  return (
    <tr>
      <td>
        {report.task.title}
        <Link className="admin-sub" to={`/admin/tasks/${report.task.id}`}>
          Open in editor
        </Link>
      </td>
      <td>
        <span className="admin-pill">{reasonLabel(report.reason)}</span>
      </td>
      <td className="admin-report__comment">{report.comment ?? '—'}</td>
      <td>{reportAge(report.created_at)}</td>
      <td>
        {tab === 'open' ? <Actions report={report} busy={busy} onAction={onAction} /> : <Outcome report={report} />}
      </td>
    </tr>
  );
}

function ReportsTable({ reports, tab, busyId, onAction }) {
  const tabLabel = REPORT_TABS.find((item) => item.value === tab).label.toLowerCase();
  return (
    <div className="admin-card">
      <table className="admin-table">
        <thead>
          <tr>
            <th>Reported item</th>
            <th>Reason</th>
            <th>Comment</th>
            <th>Age</th>
            <th>{tab === 'open' ? 'Actions' : 'Outcome'}</th>
          </tr>
        </thead>
        <tbody>
          {reports.map((report) => (
            <ReportRow key={report.id} report={report} tab={tab} busy={busyId === report.id} onAction={onAction} />
          ))}
        </tbody>
      </table>
      {reports.length === 0 && <p className="admin-empty">No {tabLabel} reports.</p>}
    </div>
  );
}

// The outcome of the last action; the empty line keeps its place so the page doesn't jump.
function ReportsNotice({ message }) {
  return (
    <p className={message ? `alert alert--${message.kind}` : 'checklist__notice'} role="status">
      {message?.text}
    </p>
  );
}

// The open tab's panel: loading, the error, or the table (children) once loaded.
function ReportsPanel({ tab, loading, error, children }) {
  return (
    <div id="report-tab-panel" role="tabpanel" aria-labelledby={`report-tab-${tab}`}>
      {loading && <Loader label="Loading reports…" />}
      {error && <p role="alert">{error}</p>}
      {!loading && !error && children}
    </div>
  );
}

export default function AdminReportsPage() {
  const [tab, setTab] = useState('open');
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async (status) => {
    setLoading(true);
    setError('');
    try {
      setReports(await reportsAdminApi.listReports(status));
    } catch {
      setError('Could not load the reports.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load(tab);
  }, [load, tab]);

  function chooseTab(value) {
    setMessage(null);
    setTab(value);
  }

  async function act(report, action) {
    setBusyId(report.id);
    setMessage(null);
    try {
      await reportsAdminApi.handleReport(report.id, action);
      setReports((current) => current.filter((item) => item.id !== report.id));
      setMessage({ kind: 'success', text: DONE[action] });
    } catch (failure) {
      if (failure?.status === CONFLICT) {
        setMessage({ kind: 'error', text: ALREADY_HANDLED });
        await load(tab);
      } else {
        setMessage({ kind: 'error', text: ACTION_FAILED });
      }
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div>
      <div className="admin-heading">
        <h1>Report queue</h1>
        {!loading && !error && <span className="admin-count">{reports.length} reports</span>}
      </div>

      <ReportTabs tab={tab} onChoose={chooseTab} />

      <ReportsNotice message={message} />

      <ReportsPanel tab={tab} loading={loading} error={error}>
        <ReportsTable reports={reports} tab={tab} busyId={busyId} onAction={act} />
      </ReportsPanel>
    </div>
  );
}
