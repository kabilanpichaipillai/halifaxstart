import { Link } from 'react-router-dom';

// #149 (wireframe #58): shown to a signed-in student who opens an admin page.
// The server already refuses them (403 Not allowed); this is the friendly version.
export default function NotAllowedPage() {
  return (
    <>
      <h1 className="screen__title">You don&apos;t have access to this page</h1>
      <p className="screen__text screen__text--muted">
        This area is for HfxStart administrators. Your student account can&apos;t open it.
      </p>
            <Link className="button button--primary screen__action" to="/checklist">
        Back to my checklist
      </Link>
    </>
  );
}