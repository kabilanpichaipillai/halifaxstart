import { useEffect, useState } from 'react';
import { guideApi } from '../api';

/**
 * #24 (wireframe p. 30): whether the student has started this task's guide without finishing it,
 * so the task page can say "Continue guide". False until known, and for tasks without a guide.
 */
export function useGuideStarted(task) {
  const [started, setStarted] = useState(false);
  const taskId = task?.has_guide ? task.id : null;

  useEffect(() => {
    if (taskId === null) return undefined;
    let active = true;
    guideApi
      .getGuide(taskId)
      .then(({ progress }) => {
        if (active) setStarted(progress.status === 'in_progress' || progress.status === 'paused');
      })
      // Without the guide's progress the button just says "Start guided application".
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [taskId]);

  return started;
}
