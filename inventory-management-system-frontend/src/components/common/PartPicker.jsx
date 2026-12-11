import { useEffect, useState } from 'react';
import { Autocomplete, Box, CircularProgress, TextField, Typography } from '@mui/material';
import { getComponents } from '../../api/componentApi';
import { colors } from '../../theme/tokens';

/** Part picker that searches as you type. */
const PartPicker = ({ value, onChange, exclude = [], placeholder = 'Search part…', sx }) => {
  const [input, setInput] = useState('');
  const [options, setOptions] = useState([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let live = true;
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await getComponents({ keyword: input, page: 0, size: 20, sortBy: 'componentName', sortDir: 'asc' });
        if (live) setOptions(res?.data?.content || []);
      } catch {
        if (live) setOptions([]);
      } finally {
        if (live) setLoading(false);
      }
    }, 250);
    return () => { live = false; clearTimeout(t); };
  }, [input]);

  return (
    <Autocomplete
      size="small"
      value={value}
      options={options}
      loading={loading}
      filterOptions={(x) => x.filter((o) => !exclude.includes(o.id) || o.id === value?.id)}
      getOptionLabel={(o) => (o ? `${o.componentName}${o.itemCode ? ` (${o.itemCode})` : ''}` : '')}
      isOptionEqualToValue={(a, b) => a.id === b.id}
      onInputChange={(_, v, reason) => reason === 'input' && setInput(v)}
      onChange={(_, v) => onChange(v)}
      renderOption={(props, o) => (
        <li {...props} key={o.id}>
          <Box sx={{ minWidth: 0 }}>
            <Typography sx={{ fontSize: '0.8125rem', fontWeight: 550 }}>{o.componentName}</Typography>
            <Typography sx={{ fontSize: '0.6875rem', color: colors.textMuted }}>
              {o.itemCode} · on hand {o.quantity} · min {o.minimumQuantity ?? 0}
            </Typography>
          </Box>
        </li>
      )}
      renderInput={(params) => (
        <TextField {...params} placeholder={placeholder} InputProps={{ ...params.InputProps,
          endAdornment: <>{loading ? <CircularProgress size={14} /> : null}{params.InputProps.endAdornment}</> }} />
      )}
      sx={{ minWidth: 240, ...sx }}
    />
  );
};

export default PartPicker;
