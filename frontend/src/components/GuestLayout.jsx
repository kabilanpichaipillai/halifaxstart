import logoUrl from '../assets/hfxstart-logo.svg';

/**
 * Signed-out shell from the Part 1 wireframes (pages 3–4): a top bar with the wordmark and an
 * optional link on the right, then a single centred column.
 */
export default function GuestLayout({ headerAside, children }) {
  return (
    <div className="guest">
      <header className="app__header guest__header">
        <span className="app__brand">
          <img className="app__logo" src={logoUrl} alt="HfxStart" />
        </span>
        {headerAside && <p className="guest__header-aside">{headerAside}</p>}
      </header>
      <main className="guest__content">{children}</main>
    </div>
  );
}
