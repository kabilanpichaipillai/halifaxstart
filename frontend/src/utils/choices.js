// #181: option lists shared by the student screens, the validation rules and the admin console.
// They live here, in a folder that imports nothing else of ours, so src/admin can read them
// without depending on src/validation.

// #56 (A2): the place types, as backend/app/schemas/admin_places.py accepts them.
export const PLACE_TYPES = [
  { value: 'service_canada', label: 'Service Canada' },
  { value: 'access_nova_scotia', label: 'Access Nova Scotia' },
  { value: 'bank', label: 'Bank' },
  { value: 'clinic', label: 'Clinic' },
  { value: 'school_office', label: 'School office' },
  { value: 'tax_clinic', label: 'Tax clinic' },
  { value: 'campus', label: 'Campus' },
  { value: 'grocery', label: 'Grocery' },
  { value: 'pharmacy', label: 'Pharmacy' },
  { value: 'other', label: 'Other' },
];

// #111: the reasons a student can pick, in the order the form lists them. The values are the
// backend's (app/schemas/reports.py ReportReason).
export const REPORT_REASONS = [
  { value: 'wrong_information', label: 'Wrong information' },
  { value: 'scam', label: 'Scam' },
  { value: 'spam', label: 'Spam' },
  { value: 'harassment', label: 'Harassment' },
  { value: 'other', label: 'Other' },
];
