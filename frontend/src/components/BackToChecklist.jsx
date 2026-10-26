import { Link } from 'react-router-dom';

// Top of the task pages (wireframes pp. 23–26).
export default function BackToChecklist() {
  return (
    <Link className="back-link task-page__back" to="/checklist">
      <span aria-hidden="true">‹ </span>Back to checklist
    </Link>
  );
}
