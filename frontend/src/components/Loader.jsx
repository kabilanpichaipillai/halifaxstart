import loaderUrl from '../assets/hfxstart-loader.svg';

/**
 * #143 brand loader for whole-page waits: the animated mark centred in the free space, with the
 * message under it. The message is the status text screen readers hear, so the mark is decorative.
 */
export default function Loader({ label = 'Loading…' }) {
  return (
    <div className="loader" role="status">
      <img className="loader__mark" src={loaderUrl} alt="" width="64" height="64" />
      <p className="loader__label">{label}</p>
    </div>
  );
}
