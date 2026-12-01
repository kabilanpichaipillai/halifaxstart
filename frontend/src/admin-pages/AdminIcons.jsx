// #165: small line icons for the admin console. They are decoration only (aria-hidden), take their
// colour from the text around them, and are sized by the .admin-icon class in styles.css.
const svgProps = {
  className: 'admin-icon',
  viewBox: '0 0 24 24',
  'aria-hidden': 'true',
  focusable: 'false',
};

export function CapIcon() {
  return (
    <svg {...svgProps}>
      <path d="M2 9l10-5 10 5-10 5z" />
      <path d="M6 11.5V16c0 1.5 2.7 3 6 3s6-1.5 6-3v-4.5" />
      <path d="M22 9v6" />
    </svg>
  );
}

export function BuildingIcon() {
  return (
    <svg {...svgProps}>
      <rect x="5" y="3" width="14" height="18" rx="1.5" />
      <path d="M9 7h2M13 7h2M9 11h2M13 11h2M9 15h2M13 15h2" />
    </svg>
  );
}

export function BookIcon() {
  return (
    <svg {...svgProps}>
      <path d="M12 6c-2-1.5-5-2-8-1.5v13c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5v-13C17 4 14 4.5 12 6z" />
      <path d="M12 6v13" />
    </svg>
  );
}

export function ShieldIcon() {
  return (
    <svg {...svgProps}>
      <path d="M12 3l8 3v6c0 4.5-3.2 7.8-8 9-4.8-1.2-8-4.5-8-9V6z" />
    </svg>
  );
}

export function CompassIcon() {
  return (
    <svg {...svgProps}>
      <circle cx="12" cy="12" r="9" />
      <path d="M15.5 8.5l-2 5-5 2 2-5z" />
    </svg>
  );
}

export function PinIcon() {
  return (
    <svg {...svgProps}>
      <path d="M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11z" />
      <circle cx="12" cy="10" r="2.5" />
    </svg>
  );
}

export function PencilIcon() {
  return (
    <svg {...svgProps}>
      <path d="M16.5 4.5l3 3L8 19l-4 1 1-4z" />
    </svg>
  );
}

export function PlusIcon() {
  return (
    <svg {...svgProps}>
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

export function SearchIcon() {
  return (
    <svg {...svgProps}>
      <circle cx="11" cy="11" r="6.5" />
      <path d="M16 16l4.5 4.5" />
    </svg>
  );
}

export function CheckCircleIcon() {
  return (
    <svg {...svgProps}>
      <circle cx="12" cy="12" r="9" />
      <path d="M8 12.5l2.7 2.7L16 9.5" />
    </svg>
  );
}

export function BusIcon() {
  return (
    <svg {...svgProps}>
      <rect x="4" y="3" width="16" height="14" rx="3" />
      <path d="M4 11h16M8 21v-4M16 21v-4" />
      <circle cx="8.5" cy="14" r=".6" />
      <circle cx="15.5" cy="14" r=".6" />
    </svg>
  );
}

export function UsersIcon() {
  return (
    <svg {...svgProps}>
      <circle cx="9" cy="8.5" r="3.2" />
      <path d="M3 20c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5" />
      <path d="M16 5.6a3.2 3.2 0 0 1 0 5.8M18 14.8c1.9.6 3 2.3 3 5.2" />
    </svg>
  );
}

export function GlobeIcon() {
  return (
    <svg {...svgProps}>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18" />
      <path d="M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z" />
    </svg>
  );
}

export function MailIcon() {
  return (
    <svg {...svgProps}>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="M3.5 7l8.5 6 8.5-6" />
    </svg>
  );
}

export function ListIcon() {
  return (
    <svg {...svgProps}>
      <rect x="5" y="3.5" width="14" height="17" rx="2" />
      <path d="M9 9l1.3 1.3L12.8 8M9 15l1.3 1.3L12.8 14M14.5 9.5H16M14.5 15.5H16" />
    </svg>
  );
}

// #49 (A6): the Feedback menu item.
export function ThumbIcon() {
  return (
    <svg {...svgProps}>
      <path
        d={
          'M7 10.5v9.5H4.5a1 1 0 0 1-1-1v-7.5a1 1 0 0 1 1-1H7zm0 0 3.8-6.6a1.9 1.9 0 0 1 3.5 1.3' +
          'L13.6 9.5h5a2 2 0 0 1 2 2.3l-1.1 6.5a2 2 0 0 1-2 1.7H7'
        }
      />
    </svg>
  );
}

export function PhoneIcon() {
  return (
    <svg {...svgProps}>
      <path
        d={
          'M6.6 3.5h2.7l1.4 3.6-1.8 1.2a11 11 0 0 0 5.8 5.8l1.2-1.8 3.6 1.4v2.7a2 2 0 0 1-2.2 2' +
          'A15.5 15.5 0 0 1 4.6 5.7a2 2 0 0 1 2-2.2z'
        }
      />
    </svg>
  );
}

// #112: the report queue's menu item.
export function FlagIcon() {
  return (
    <svg {...svgProps}>
      <path d="M5 21V4" />
      <path d="M5 4h11l-2 4 2 4H5" />
    </svg>
  );
}

// #110/#23b (A9): the Guides menu item (a signpost).
export function SignpostIcon() {
  return (
    <svg {...svgProps}>
      <path d="M12 3v18M12 5h6l2.5 2.5L18 10h-6M12 12H6l-2.5 2.5L6 17h6" />
    </svg>
  );
}
