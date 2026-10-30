/*
 * #24 SIN guide: six steps (info, question, checklist, link out). The wording, links and dates are
 * placeholders like the rest of the mock content (example.org, made-up dates): the content owner
 * writes them (#24, Q13), and every step must keep a source link and a last verified date.
 *
 * A question's `options` are the only answers the guide accepts, so nothing can ever hold a SIN
 * number (CLAUDE.md §8). An option with `pause` stops the guide there (no study permit).
 * `{deadline}` in a body line is filled in with the student's SIN due date.
 */

const SERVICE_CANADA_SOURCE = {
  label: 'Service Canada',
  url: 'https://example.org/service-canada/sin',
  last_verified_at: '2026-10-01',
};

export const SIN_GUIDE = {
  id: 'sin',
  title: 'SIN guide',
  finishedMessage: 'Your SIN task is now marked Applied.',
  steps: [
    {
      id: 'about',
      type: 'info',
      title: 'What a SIN is and why you need one',
      body: [
        'A Social Insurance Number (SIN) is a 9-digit number you need to work in Canada and to ' +
          'get paid. Banks and employers will ask for it.',
        'Applying is free. Never pay anyone to apply for you.',
        '{deadline}',
      ],
      source: SERVICE_CANADA_SOURCE,
    },
    {
      id: 'study-permit',
      type: 'question',
      title: 'Do you have your study permit with the work condition?',
      body: ['Your permit says whether you can work in Canada. You need that to apply for a SIN.'],
      options: [
        { value: 'yes', label: 'Yes, it has the work condition' },
        {
          value: 'no',
          label: 'Not yet',
          pause: {
            title: 'Contact your international student office',
            body: [
              "You can't apply for a SIN without a study permit that lets you work. Your " +
                'international student office can help you get it sorted.',
              "Come back to this guide when you have it, and you'll pick up from here.",
            ],
            link: {
              label: 'Find your international student office',
              url: 'https://example.org/international-student-office',
            },
          },
        },
      ],
      source: {
        label: 'Immigration, Refugees and Citizenship Canada',
        url: 'https://example.org/ircc/work-off-campus',
        last_verified_at: '2026-10-01',
      },
    },
    {
      id: 'apply-method',
      type: 'question',
      title: 'Apply online or in person?',
      body: ['Both are free and give you the same SIN.'],
      options: [
        {
          value: 'online',
          label: 'Online',
          description: 'Upload copies of your documents. Your SIN comes by mail.',
        },
        {
          value: 'in_person',
          label: 'In person',
          description: 'Bring the originals to a Service Canada Centre. Usually same day.',
        },
      ],
      source: SERVICE_CANADA_SOURCE,
    },
    {
      id: 'documents',
      type: 'checklist',
      title: 'Gather your documents',
      body: ['Tick each one when you have it ready.'],
      items: [
        { id: 'study-permit', label: 'Study permit' },
        { id: 'passport', label: 'Passport' },
        { id: 'enrolment', label: 'Proof of enrolment' },
        {
          id: 'digital-copies',
          label: 'Digital copies of each, under 5 MB each',
          when: { 'apply-method': 'online' },
        },
      ],
      source: SERVICE_CANADA_SOURCE,
    },
    {
      id: 'apply',
      type: 'link_out',
      // Next on this step finishes the guide and marks the task Applied.
      nextLabel: "I've applied",
      // The step looks different for each answer to "Apply online or in person?".
      variantOf: 'apply-method',
      variants: {
        online: {
          title: 'Apply online with Service Canada',
          body: ['The official application opens in a new tab. Come back here when you’re done.'],
          link: {
            label: 'Open the official application',
            url: 'https://example.org/service-canada/sin-apply-online',
          },
        },
        in_person: {
          title: 'Apply in person at Service Canada',
          // The visit pack (#55) will replace this with the full printable page.
          body: ['Bring the original documents. You usually get your SIN the same day.'],
          showsPlace: true,
        },
      },
      source: SERVICE_CANADA_SOURCE,
    },
    {
      id: 'done',
      type: 'info',
      title: "You're done with the guide",
      body: [
        "You'll get a confirmation letter. We've marked this Applied — we'll remind you if it's " +
          'late.',
        'When your SIN arrives, come back and mark the task Done.',
      ],
      source: SERVICE_CANADA_SOURCE,
    },
  ],
};
