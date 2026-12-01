import {
  CONSULATE_DIRECTORY_URL,
  safeWebsiteUrl,
  toMailtoHref,
} from '../emergency/consulate';
import { DOMESTIC_COUNTRY_CODE } from '../utils/countries';
import { toTelHref } from '../emergency/phone';

// A big tappable row in the same style as the Emergency page's phone rows.
function ActionRow({ href, label, value, action, ariaLabel, external = false }) {
  return (
    <li>
      <a
        className="contact"
        href={href}
        aria-label={ariaLabel}
        {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
      >
        <span className="contact__info">
          <span className="contact__name">{label}</span>
          <span className="contact__number">{value}</span>
        </span>
        <span className="contact__call" aria-hidden="true">
          {action}
        </span>
      </a>
    </li>
  );
}

function DirectoryLink() {
  return (
    <>
      <p className="emergency-section__hint">
        We don&apos;t have your consulate&apos;s details yet. The Government of Canada lists every
        embassy and consulate in Canada.
      </p>
      <ul className="emergency-section__list">
        <ActionRow
          href={CONSULATE_DIRECTORY_URL}
          label="Foreign Representatives in Canada"
          value="Government of Canada"
          action="Open"
          ariaLabel="Find your embassy or consulate in Canada (opens in a new tab)"
          external
        />
      </ul>
    </>
  );
}

// Exported for the "All consulates" box (ConsulateDirectory.jsx), so both show a consulate alike.
export function ConsulateDetails({ consulate }) {
  const { office_name: name, city, address, phone, email } = consulate;
  const website = consulate.official_url && safeWebsiteUrl(consulate.official_url);
  return (
    <>
      <div className="consulate">
        <p className="consulate__name">{name}</p>
        {city && <p className="consulate__line">{city}</p>}
        {address && <p className="consulate__line">{address}</p>}
      </div>
      <ConsulateContacts name={name} phone={phone} email={email} website={website} />
    </>
  );
}

// Call, Email and Website rows, for whichever the consulate has.
function ConsulateContacts({ name, phone, email, website }) {
  return (
    <ul className="emergency-section__list">
      {phone && (
        <ActionRow
          href={toTelHref(phone)}
          label="Phone"
          value={phone}
          action="Call"
          ariaLabel={`Call ${name}, ${phone}`}
        />
      )}
      {email && (
        <ActionRow
          href={toMailtoHref(email)}
          label="Email"
          value={email}
          action="Email"
          ariaLabel={`Email ${name}, ${email}`}
        />
      )}
      {website && (
        <ActionRow
          href={website}
          label="Website"
          value={new URL(website).hostname}
          action="Open"
          ariaLabel={`Open the ${name} website (opens in a new tab)`}
          external
        />
      )}
    </ul>
  );
}

// The consulate on file, "Loading" before the first answer, else the Government of Canada directory.
function consulateContent(data, status) {
  if (data?.consulate) return <ConsulateDetails consulate={data.consulate} />;
  if (!data && status === 'loading') return <p className="emergency-section__hint">Loading your consulate…</p>;
  return <DirectoryLink />;
}

/**
 * #64: the consulate for the student's home country, or the Government of Canada directory when
 * we have none on file, so the section is never empty. Hidden for Canadian students.
 */
export default function ConsulateSection({ data, status }) {
  if (data?.home_country === DOMESTIC_COUNTRY_CODE) return null;
  const content = consulateContent(data, status);

  return (
    <section
      className="emergency-section emergency-section--consulate"
      aria-labelledby="emergency-section-consulate"
    >
      <h2 id="emergency-section-consulate" className="emergency-section__title">
        Consulate
      </h2>
      {content}
    </section>
  );
}
