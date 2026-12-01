import { useState } from 'react';
import { useParams } from 'react-router-dom';
import ReportProblem from '../components/ReportProblem';
import TaskFeedback from '../components/TaskFeedback';
import BackLink from '../components/BackToChecklist';
import { useTask } from '../hooks/usePersonalTask';
import { useGuideStarted } from '../hooks/useGuideStarted';
import {
  DocumentsSection,
  LockedBanner,
  OfficialLinks,
  Section,
  TaskHeader,
  TaskLoadState,
  TaskSide,
} from '../task/TaskParts';
import { useDocumentTicks, useTaskStatus } from '../task/useTaskStatus';
import { todayInHalifax } from '../utils/dates';

/**
 * #18 Task page (wireframe p. 23, layout from the PRD, Q14), with the #21 status selector, Mark
 * done with Undo and tickable documents. #180: its parts live in src/task.
 */
export default function TaskPage() {
  const { taskId } = useParams();
  const { status: loadStatus, task, retry, updateTask } = useTask(taskId);
  const guideStarted = useGuideStarted(task);
  const [today] = useState(todayInHalifax);
  const status = useTaskStatus(task, updateTask);
  const { tickError, toggleDocument } = useDocumentTicks(task, updateTask);

  if (loadStatus !== 'ready') return <TaskLoadState status={loadStatus} retry={retry} />;

  const withSide = task.place || task.has_guide;
  return (
    <article className={withSide ? 'task-page task-page--with-place' : 'task-page'}>
      <BackLink />
      {task.locked && <LockedBanner blockers={task.blocked_by} />}

      <div className="task-page__main">
        <TaskHeader task={task} today={today} status={status} />

        <Section id="task-what-heading" title="What to do">
          <p className="task-page__notes">{task.full_description}</p>
        </Section>

        <DocumentsSection task={task} tickError={tickError} onToggle={toggleDocument} />

        <OfficialLinks task={task} today={today} />
      </div>

      {withSide && <TaskSide task={task} today={today} guideStarted={guideStarted} />}

      {/* #59: last on the page, after the office too. Keyed so another task starts fresh. */}
      <TaskFeedback key={task.id} taskId={task.id} />
      {/* #111: the very last thing on the page (task-page anatomy, PRD Q14). */}
      <ReportProblem key={`report-${task.id}`} taskId={task.id} />
    </article>
  );
}
