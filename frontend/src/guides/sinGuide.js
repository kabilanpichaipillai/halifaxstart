/*
 * #24 SIN guide, following the wireframes (pp. 30–35): six steps (info, question, checklist, link
 * out). The wording, links and dates are placeholders like the rest of the mock content
 * (example.org, made-up dates): the content owner writes them (#24, Q13), and every step must keep
 * a source link and a last verified date.
 *
 * A question's `options` are the only answers the guide accepts, so nothing can ever hold a SIN
 * number (CLAUDE.md §8). An option can `pause` the guide (no study permit, p. 32; `pause.link` opens
 * outside the app, `pause.task` links a checklist task), send the student
 * back with `goTo` (application not submitted yet, p. 34) or `finish` it (p. 35).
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
  backLabel: 'Back to the SIN task',
  // p. 35: the screen after "Yes, I submitted it".
  finishedMessage: 'Your SIN task is now marked Applied.',
  finishedTitle: "You're done with the guide",
  finishedBody: ['When your SIN arrives, come back and mark the task Done.'],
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
      body: [
        'You get it at the airport or border when you first arrive in Canada. Check that it says ' +
          'you may work on or off campus: you need that condition to get a SIN.',
      ],
      options: [
        { value: 'yes', label: 'Yes, I have it' },
        {
          value: 'no',
          label: 'Not yet',
          pause: {
            title: 'You need a study permit that lets you work',
            body: [
              "As a student, you can't apply for a SIN without it. Contact your international " +
                'student office: they can help you get it or have it corrected.',
              "Come back to this guide once you have it and you'll pick up from here.",
            ],
            // #24: the client's "Contact your international student office" with a link.
            // Placeholder until the content owner gives each school's office (Q13).
            link: {
              label: 'Contact your international student office',
              url: 'https://example.org/international-student-office',
            },
            // The task this links to (p. 32: "Go to Confirm your study permit"), by slug.
            task: 'study-permit',
          },
        },
      ],
      source: {
        label: 'Immigration, Refugees and Citizenship Canada',
        url: 'https://example.org/ircc/study-permit',
        last_verified_at: '2026-10-01',
      },
    },
    {
      id: 'documents',
      type: 'checklist',
      title: 'Gather your documents',
      body: ['Tick each one when you have it ready.'],
      // p. 33: the SIN task's own document list, so the ticks match the task page.
      items: 'task_documents',
      source: SERVICE_CANADA_SOURCE,
    },
    {
      id: 'at-the-office',
      type: 'info',
      title: 'What happens at the office',
      body: [
        'An agent checks your original documents and asks a few questions. Copies are not ' +
          'accepted.',
        'You usually get your SIN the same day, on a printed confirmation letter.',
      ],
      // The Service Canada office from Places until the visit pack (#55) exists.
      showsPlace: true,
      source: SERVICE_CANADA_SOURCE,
    },
    {
      id: 'apply',
      type: 'link_out',
      title: 'Apply with Service Canada',
      body: ['The official page opens in a new tab. Come back here when you’re done.'],
      link: {
        label: 'Open the official page',
        url: 'https://example.org/service-canada/sin-apply',
      },
      source: SERVICE_CANADA_SOURCE,
    },
    {
      id: 'submitted',
      type: 'question',
      title: 'Did you submit your application?',
      body: [],
      options: [
        { value: 'yes', label: 'Yes', finish: true },
        { value: 'no', label: 'No, not yet', goTo: 'apply' },
      ],
      source: SERVICE_CANADA_SOURCE,
    },
  ],
};
