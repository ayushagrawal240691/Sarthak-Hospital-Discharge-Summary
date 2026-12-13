// A small made-up template and made-up readings (no real patients).
export const SECTIONS = [
  { id: 'patient', title: 'Patient details', kind: 'fields', fields: [{ id: 'name', label: 'Patient', required: true }, { id: 'ageSex', label: 'Age / Sex' }] },
  { id: 'diagnosis', title: 'Final diagnosis', kind: 'list', required: true },
  { id: 'course', title: 'Course in hospital', kind: 'text' },
  { id: 'investigations', title: 'Key investigations', kind: 'table', columns: [{ id: 'test', label: 'Test' }, { id: 'result', label: 'Result' }, { id: 'date', label: 'Date' }] },
]
export const PAGES = [
  { photo: 1, kind: 'prescription', date: '05/12/2026', title: 'Discharge prescription', findings: [{ type: 'discharge_medicine', label: 'Tab Pan 40', text: '1-0-0 x 15 days', unsure: '' }] },
  { photo: 2, kind: 'lab_report', date: '03/12/2026', title: 'RFT', findings: [{ type: 'investigation', label: 'S. Creatinine', text: '1.4 mg/dL', unsure: 'last digit faint' }] },
]
