import { Type, AlignLeft, Hash, CalendarDays, ListChecks, CheckSquare, Link2, AtSign } from 'lucide-react';
import { formatDate } from './dates';

/** The field types a company can choose from, with the look used everywhere (F8). */
export const FIELD_TYPES = [
  { key: 'TEXT', label: 'Short text', icon: Type, color: '#2F6DB5', hint: 'A name, code or short note', example: 'Shelf life: 6 months' },
  { key: 'LONG_TEXT', label: 'Paragraph', icon: AlignLeft, color: '#5B6B82', hint: 'Longer notes over several lines', example: 'Storage and handling instructions…' },
  { key: 'NUMBER', label: 'Number', icon: Hash, color: '#3C8C6A', hint: 'Weight, voltage, pack size…', example: '12.5' },
  { key: 'DATE', label: 'Date', icon: CalendarDays, color: '#D9822B', hint: 'Expiry, warranty, next service…', example: '2027-03-31' },
  { key: 'DROPDOWN', label: 'Dropdown', icon: ListChecks, color: '#7E6CC4', hint: 'Pick one from your own list', example: 'Grade A' },
  { key: 'CHECKBOX', label: 'Yes / No', icon: CheckSquare, color: '#3C9C9C', hint: 'A tick box', example: 'Yes' },
  { key: 'URL', label: 'Link', icon: Link2, color: '#B45FA8', hint: 'Datasheet, website, drive file', example: 'https://example.com/datasheet.pdf' },
  { key: 'EMAIL', label: 'Email', icon: AtSign, color: '#C1524A', hint: 'A contact address', example: 'orders@vendor.com' },
];
export const fieldType = (key) => FIELD_TYPES.find((t) => t.key === key) || FIELD_TYPES[0];

/** A stored value as text for tables and detail views. */
export const formatCustomValue = (field, value) => {
  if (value == null || value === '') return '';
  switch (field.type) {
    case 'DATE': return formatDate(value);
    case 'CHECKBOX': return value === 'true' ? 'Yes' : 'No';
    case 'NUMBER': return Number(value).toLocaleString(undefined, { maximumFractionDigits: 6 });
    case 'URL': return value.replace(/^https?:\/\//i, '');
    default: return value;
  }
};

/** Missing required fields, by label (checked before saving to spare a round trip). */
export const missingRequired = (fields, values) => fields
  .filter((f) => f.required && f.type !== 'CHECKBOX' && !String(values?.[f.key] ?? '').trim())
  .map((f) => f.label);
