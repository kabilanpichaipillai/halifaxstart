import { Link } from 'react-router-dom';
import ConsulateDirectory from '../components/ConsulateDirectory';
import ConsulateSection from '../components/ConsulateSection';
import { GENERAL_CONTACTS } from '../emergency/generalContacts';
import { toTelHref } from '../emergency/phone';
import { useEmergencyContacts } from '../hooks/useEmergencyContacts';

// #63 (wireframe p. 36): five sections, in the order the story lists them.
const SECTIONS = [
  { key: 'emergency', title: 'Emergency' },
  { key: 'campus_security', title: 'Campus security' },
  { key: 'mental_health', title: 'Mental health' },
  { key: 'health', title: 'Health' },
  { key: 'police', title: 'Non-emergency police' },
];

const savedDateFormat = new Intl.DateTimeFormat('en-CA', {
  dateStyle: 'long',
  timeZone: 'America/Halifax',
});

function statusMessage(status, savedAt) {
  const savedOn = savedAt && savedDateFormat.format(new Date(savedAt));
  if (status === 'offline') {
    return savedOn
      ? `You're offline. These numbers were saved on ${savedOn}.`
      : "You're offline. Your campus numbers will show once you're back online.";
  }
  if (status === 'error') {
    return savedOn
      ? `We couldn't update these numbers. They were saved on ${savedOn}.`
      : "We couldn't load your campus numbers. The numbers below are the same for everyone.";
  }
  return null;
}

function ContactRow({ contact }) {
  const { name, phone } = contact;
  return (
    <li>
      <a className="contact" href={toTelHref(phone)} aria-label={`Call ${name}, ${phone}`}>
        <span className="contact__info">
          <span className="contact__name">{name}</span>
          <span className="contact__number">{phone}</span>
        </span>
        <span className="contact__call" aria-hidden="true">
          Call
        </span>
      </a>
    </li>
  );
}

function CampusHint({ hasData, status }) {
  if (hasData) {
    return (
      <p className="emergency-section__hint">
        <Link className="link" to="/profile">
          Add your school in Profile
        </Link>{' '}
        to see your campus numbers.
      </p>
    );
  }
  return (
    <p className="emergency-section__hint">
      {status === 'loading'
        ? 'Loading your campus numbers…'
        : "Your campus security number isn't available right now."}
    </p>
  );
}

// Before the first answer (and with nothing saved offline) the page shows the general numbers.
function pageData(data) {
  return { contacts: data?.contacts ?? GENERAL_CONTACTS, school: data?.school ?? null };
}

/** #63: every number a student may need in an emergency, two taps from anywhere, even offline. */
export default function EmergencyPage() {
  const { data, savedAt, status } = useEmergencyContacts();
  const { contacts, school } = pageData(data);
  const message = statusMessage(status, savedAt);

  return (
    <div className="screen__body">
      <h1 className="screen__title emergency__title">Emergency</h1>
      <p className="screen__text screen__text--muted">
        {school ? `Numbers for ${school.name} students.` : 'Numbers for students in Halifax.'}
      </p>
      <p className="emergency__lead">If someone is in immediate danger, call 911.</p>

      {message && (
        <p className="alert alert--warning emergency__status" role="status">
          {message}
        </p>
      )}

      {SECTIONS.map(({ key, title }) => {
        const rows = contacts.filter((contact) => contact.section === key);
        return (
          <section
            key={key}
            className={`emergency-section emergency-section--${key}`}
            aria-labelledby={`emergency-section-${key}`}
          >
            <h2 id={`emergency-section-${key}`} className="emergency-section__title">
              {title}
            </h2>
            {rows.length > 0 && (
              <ul className="emergency-section__list">
                {rows.map((contact) => (
                  <ContactRow key={contact.id} contact={contact} />
                ))}
              </ul>
            )}
            {key === 'campus_security' && !school && (
              <CampusHint hasData={Boolean(data)} status={status} />
            )}
          </section>
        );
      })}

      <ConsulateSection data={data} status={status} />
      <ConsulateDirectory
        consulates={data?.consulates}
        featuredCodes={data?.featured_country_codes}
      />
    </div>
  );
}
