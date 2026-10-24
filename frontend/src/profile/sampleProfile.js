/*
 * #14 UI phase: sample data so the Profile page can show and edit every field before it is wired
 * to GET/PATCH /api/v1/onboarding and GET /api/v1/schools. Nothing here is saved anywhere.
 * Values follow wireframe p. 16 (no display name yet, so the row offers "Add").
 */
export const SAMPLE_SCHOOLS = [
  { id: 1, short_name: 'DAL', name: 'Dalhousie University' },
  { id: 2, short_name: 'SMU', name: "Saint Mary's University" },
  { id: 3, short_name: 'MSVU', name: 'Mount Saint Vincent University' },
  { id: 4, short_name: 'NSCC', name: 'Nova Scotia Community College' },
  { id: 5, short_name: 'OTHER', name: 'Other' },
];

export const SAMPLE_PROFILE = {
  display_name: '',
  school_id: 1,
  program: 'Master of Applied Computer Science',
  arrival_date: '2026-08-24',
  home_country: 'NG',
  is_international: true,
};
