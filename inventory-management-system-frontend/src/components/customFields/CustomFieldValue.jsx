import { Box } from '@mui/material';
import { Check, X, ExternalLink } from 'lucide-react';
import { fieldType, formatCustomValue } from '../../utils/customFields';
import { colors, fade } from '../../theme/tokens';

/** One stored custom value, shown the way its type suggests (F8). */
const CustomFieldValue = ({ field, value, empty = '—' }) => {
  if (value == null || value === '') return <Box component="span" sx={{ color: colors.textMuted }}>{empty}</Box>;
  const t = fieldType(field.type);
  const text = formatCustomValue(field, value);
  switch (field.type) {
    case 'CHECKBOX': {
      const yes = value === 'true';
      const Icon = yes ? Check : X;
      return (
        <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.4, fontWeight: 650, color: yes ? colors.success : colors.textMuted }}>
          <Icon size={13} />{text}
        </Box>
      );
    }
    case 'DROPDOWN':
      return (
        <Box component="span" sx={{ px: 0.9, py: 0.2, borderRadius: 999, fontSize: '0.75rem', fontWeight: 700, bgcolor: fade(t.color, 0.12), color: t.color, whiteSpace: 'nowrap' }}>
          {text}
        </Box>
      );
    case 'URL':
      return (
        <Box component="a" href={value} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}
          sx={{ color: colors.primary, display: 'inline-flex', alignItems: 'center', gap: 0.4, textDecoration: 'none', '&:hover': { textDecoration: 'underline' }, maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {text}<ExternalLink size={12} style={{ flexShrink: 0 }} />
        </Box>
      );
    case 'EMAIL':
      return <Box component="a" href={`mailto:${value}`} onClick={(e) => e.stopPropagation()} sx={{ color: colors.primary, textDecoration: 'none' }}>{text}</Box>;
    case 'NUMBER':
      return <Box component="span" sx={{ fontVariantNumeric: 'tabular-nums' }}>{text}</Box>;
    default:
      return <Box component="span" sx={{ whiteSpace: field.type === 'LONG_TEXT' ? 'pre-wrap' : undefined }}>{text}</Box>;
  }
};

export default CustomFieldValue;
