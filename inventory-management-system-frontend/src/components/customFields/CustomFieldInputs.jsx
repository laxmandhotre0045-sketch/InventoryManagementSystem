import { Box, Checkbox, FormControlLabel, Grid, InputAdornment, MenuItem, TextField, Typography } from '@mui/material';
import { Sparkles } from 'lucide-react';
import { fieldType } from '../../utils/customFields';
import { colors, fade } from '../../theme/tokens';

/**
 * Inputs for a record's custom fields (F8), laid out on a two-column grid.
 * `values` is { fieldKey: string }; `onChange(key, value)` reports one edit.
 */
const CustomFieldInputs = ({ fields, values, onChange, title = 'More details', showTitle = true, disabled = false }) => {
  if (!fields?.length) return null;
  return (
    <Box sx={{ mt: 2.5 }}>
      {showTitle && (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1.5 }}>
          <Box sx={{ width: 26, height: 26, borderRadius: 1.5, display: 'grid', placeItems: 'center', bgcolor: fade(colors.primary, 0.1), color: colors.primary }}>
            <Sparkles size={14} />
          </Box>
          <Typography sx={{ fontWeight: 700, fontSize: '0.875rem' }}>{title}</Typography>
          <Box sx={{ flex: 1, height: 1, bgcolor: colors.border, ml: 1 }} />
        </Box>
      )}
      <Grid container spacing={2}>
        {fields.map((f) => (
          <Grid item xs={12} sm={f.type === 'LONG_TEXT' ? 12 : 6} key={f.key}>
            <CustomFieldInput field={f} value={values?.[f.key] ?? ''} onChange={(v) => onChange(f.key, v)} disabled={disabled} />
          </Grid>
        ))}
      </Grid>
    </Box>
  );
};

export const CustomFieldInput = ({ field: f, value, onChange, disabled }) => {
  const t = fieldType(f.type);
  const Icon = t.icon;
  const adorn = { startAdornment: <InputAdornment position="start"><Icon size={15} color={t.color} /></InputAdornment> };
  const common = { label: f.label, fullWidth: true, required: f.required, disabled, helperText: f.helpText || ' ', value };

  if (f.type === 'CHECKBOX') {
    return (
      <Box sx={{ px: 1.5, py: 0.5, borderRadius: 1.5, border: `1px solid ${colors.border}`, minHeight: 56, display: 'flex', alignItems: 'center' }}>
        <FormControlLabel
          control={<Checkbox checked={value === 'true'} disabled={disabled} onChange={(e) => onChange(e.target.checked ? 'true' : 'false')}
            sx={{ '&.Mui-checked': { color: t.color } }} />}
          label={<Box><Typography sx={{ fontSize: '0.875rem', fontWeight: 600 }}>{f.label}</Typography>
            {f.helpText && <Typography sx={{ fontSize: '0.72rem', color: colors.textMuted }}>{f.helpText}</Typography>}</Box>}
        />
      </Box>
    );
  }
  if (f.type === 'DROPDOWN') {
    return (
      <TextField select {...common} onChange={(e) => onChange(e.target.value)} InputProps={adorn}>
        {!f.required && <MenuItem value=""><em>—</em></MenuItem>}
        {f.options.map((o) => <MenuItem key={o} value={o}>{o}</MenuItem>)}
      </TextField>
    );
  }
  const type = { NUMBER: 'number', DATE: 'date', URL: 'url', EMAIL: 'email' }[f.type] || 'text';
  return (
    <TextField {...common} type={type} multiline={f.type === 'LONG_TEXT'} minRows={f.type === 'LONG_TEXT' ? 3 : undefined}
      onChange={(e) => onChange(e.target.value)}
      InputLabelProps={f.type === 'DATE' ? { shrink: true } : undefined}
      InputProps={f.type === 'LONG_TEXT' ? undefined : adorn}
      placeholder={f.type === 'URL' ? 'https://' : undefined} />
  );
};

export default CustomFieldInputs;
