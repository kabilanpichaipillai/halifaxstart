import { useEffect, useState } from "react";
import { notificationsApi } from "../api";
import Loader from "../components/Loader";

// #185 (#62): the three email switches. Each one saves as soon as it changes.
const SWITCHES = [
  {
    name: "deadline_reminders",
    label: "Deadline reminders",
    hint: "An email 7, 3 and 1 day before a task is due.",
  },
  {
    name: "next_step_emails",
    label: "Next-step notifications",
    hint: "An email when finishing a task unlocks new ones.",
  },
  {
    name: "weekly_summary",
    label: "Weekly summary",
    hint: "A Monday morning email with your progress and next deadlines.",
  },
];

function SwitchRow({ item, on, onChange }) {
  const nameId = `${item.name}-name`;
  const hintId = `${item.name}-hint`;
  return (
    <li className="notification-switch">
      <label className="notification-switch__label">
        <span className="notification-switch__text">
          <span className="notification-switch__name" id={nameId}>
            {item.label}
          </span>
          <span className="notification-switch__hint" id={hintId}>
            {item.hint}
          </span>
        </span>
        <input
          type="checkbox"
          role="switch"
          className="notification-switch__input"
          checked={on}
          aria-labelledby={nameId}
          aria-describedby={hintId}
          onChange={(event) => onChange(item.name, event.target.checked)}
        />
      </label>
    </li>
  );
}

export default function NotificationsPage() {
  const [switches, setSwitches] = useState(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saveState, setSaveState] = useState("idle");

  useEffect(() => {
    let active = true;
    notificationsApi
      .getNotificationSettings()
      .then((saved) => active && setSwitches(saved))
      .catch(() => active && setLoadFailed(true));
    return () => {
      active = false;
    };
  }, []);

  async function handleChange(name, on) {
    // Shown at once; put back if the save fails, so the page never shows an unsaved switch.
    setSwitches((current) => ({ ...current, [name]: on }));
    setSaveState("saving");
    try {
      setSwitches(
        await notificationsApi.updateNotificationSettings({ [name]: on }),
      );
      setSaveState("saved");
    } catch {
      setSwitches((current) => ({ ...current, [name]: !on }));
      setSaveState("failed");
    }
  }

  if (loadFailed) {
    return (
      <div className="screen__body">
        <h1 className="screen__title">Notifications</h1>
        <p className="alert alert--error" role="alert">
          We couldn’t load your notification settings. Please try again later.
        </p>
      </div>
    );
  }
  if (!switches) return <Loader label="Loading your notification settings…" />;

  return (
    <div className="screen__body">
      <h1 className="screen__title">Notifications</h1>
      <p className="screen__text screen__text--muted">
        Choose which emails HfxStart sends you.
      </p>
      <ul className="notification-switches">
        {SWITCHES.map((item) => (
          <SwitchRow
            key={item.name}
            item={item}
            on={switches[item.name]}
            onChange={handleChange}
          />
        ))}
      </ul>
      <p className="notification-switches__saved" role="status">
        {saveState === "saved" ? "Saved" : ""}
      </p>
      {saveState === "failed" && (
        <p className="alert alert--error" role="alert">
          We couldn’t save that change. Please try again.
        </p>
      )}
    </div>
  );
}
