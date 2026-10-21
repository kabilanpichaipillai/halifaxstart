import { Link } from 'react-router-dom';

// Stand-in for public screens owned by other stories (reset #7, Google #10, emergency #63).
export default function PlaceholderPage({ title, description }) {
  return (
    <main className="screen">
      <div className="screen__top-bar">
        <Link className="back-link" to="/">
          ← Back
        </Link>
      </div>
      <h1 className="screen__title">{title}</h1>
      <p className="screen__text screen__text--muted">{description}</p>
    </main>
  );
}
