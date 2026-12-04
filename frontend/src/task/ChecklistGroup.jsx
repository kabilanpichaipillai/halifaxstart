import TaskRow from './TaskRow';

/** #17: one of the four groups. The header button opens and closes it and shows the count. */
export default function ChecklistGroup({
  group,
  today,
  open,
  onToggleOpen,
  onToggleDone,
  onOpenLocked,
}) {
  const headingId = `checklist-group-${group.key}`;
  const listId = `${headingId}-tasks`;
  const count = group.tasks.length;
  // Everything here is done and hidden: say so rather than "Nothing coming up soon".
  const emptyText = group.hiddenCount ? 'All done here.' : group.empty;

  return (
    <section className="checklist-group" aria-labelledby={headingId}>
      <h2 className="checklist-group__heading">
        <button
          type="button"
          id={headingId}
          className="checklist-group__toggle"
          aria-expanded={open}
          aria-controls={listId}
          onClick={onToggleOpen}
        >
          <span className="checklist-group__caret" aria-hidden="true">
            {open ? '▾' : '▸'}
          </span>
          {group.label}
          <span className="checklist-group__count">
            {count}
            <span className="visually-hidden">{count === 1 ? ' task' : ' tasks'}</span>
          </span>
        </button>
      </h2>
      {/* A closed group's rows aren't rendered at all, which keeps the page light on phones. */}
      <div id={listId} hidden={!open}>
        {!open ? null : count ? (
          <ul className="checklist-group__list">
            {group.tasks.map((task) => (
              <TaskRow
                key={`${task.is_personal ? 'personal' : 'task'}-${task.id}`}
                task={task}
                today={today}
                onToggleDone={onToggleDone}
                onOpenLocked={onOpenLocked}
              />
            ))}
          </ul>
        ) : (
          <p className="checklist-group__empty">{emptyText}</p>
        )}
      </div>
    </section>
  );
}
