import { Link } from 'react-router-dom';

// Stand-in for screens owned by other stories (log in #5, Google #10, onboarding #13).
export default function PlaceholderPage({ title, description }) {
  return (
    <main className="screen">
      <div className="screen__top-bar">
        <Link className="back-link" to="/signup">
          ← Back
        </Link>
      </div>
      <h1 className="screen__title">{title}</h1>
      <p className="screen__text screen__text--muted">{description}</p>
    </main>
  );
}
