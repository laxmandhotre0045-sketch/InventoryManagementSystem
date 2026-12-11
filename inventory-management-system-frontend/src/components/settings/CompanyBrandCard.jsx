import { useRef, useState } from 'react';
import { Box, Button, Typography, CircularProgress } from '@mui/material';
import { ImagePlus, Trash2, Building2, Coins, CalendarDays, Receipt } from 'lucide-react';
import axiosClient from '../../api/axiosClient';
import { useCompanyPrefs } from '../../context/CompanyPrefsContext';
import { formatCurrency, formatCompact } from '../../utils/currency';
import { formatDate, formatDateTime, companyNow } from '../../utils/dates';
import { colors, fade } from '../../theme/tokens';

/**
 * Settings → Company: the company logo (upload / replace / remove) and a live preview
 * of how money and dates read across the app with the saved preferences.
 */
const CompanyBrandCard = ({ notify, companyName }) => {
  const { prefs, reload } = useCompanyPrefs();
  const input = useRef(null);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);

  const upload = async (file) => {
    if (!file) return;
    if (file.size > 512 * 1024) { notify('The logo must be 512 KB or smaller', 'error'); return; }
    const form = new FormData();
    form.append('file', file);
    setBusy(true);
    try {
      await axiosClient.put('/company/logo', form, { headers: { 'Content-Type': 'multipart/form-data' } });
      await reload();
      notify('Logo updated');
    } catch (err) {
      notify(err.response?.data?.message || 'Could not upload the logo', 'error');
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };

  const remove = async () => {
    setBusy(true);
    try {
      await axiosClient.delete('/company/logo');
      await reload();
      notify('Logo removed');
    } catch (err) {
      notify(err.response?.data?.message || 'Could not remove the logo', 'error');
    } finally {
      setBusy(false);
    }
  };

  const samples = [
    { icon: Coins, label: 'Money', value: formatCurrency(1234567.5), sub: `Short: ${formatCompact(1234567.5)}`, color: colors.success },
    { icon: CalendarDays, label: 'Dates', value: formatDate(companyNow()), sub: formatDateTime(companyNow()), color: colors.info },
    { icon: Receipt, label: 'Tax', value: `${prefs.defaultTaxRate || 0}% default`, sub: prefs.taxNumber ? `Tax no. ${prefs.taxNumber}` : 'No tax number yet', color: colors.warning },
  ];

  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '320px 1fr' }, gap: 2, mb: 3 }}>
      <Box
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); upload(e.dataTransfer.files?.[0]); }}
        sx={{
          p: 2, borderRadius: 3, border: `2px dashed ${drag ? colors.primary : colors.borderStrong}`,
          bgcolor: drag ? fade(colors.primary, 0.05) : colors.paper, transition: 'all .2s',
          display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: 1.25,
        }}
      >
        <Box sx={{
          width: '100%', height: 96, borderRadius: 2, display: 'grid', placeItems: 'center',
          bgcolor: prefs.logoUrl ? '#fff' : fade(colors.primary, 0.06), border: `1px solid ${colors.border}`,
        }}>
          {busy ? <CircularProgress size={26} /> : prefs.logoUrl ? (
            <Box component="img" src={prefs.logoUrl} alt="Company logo" sx={{ maxWidth: '85%', maxHeight: 76, objectFit: 'contain' }} />
          ) : (
            <Box sx={{ color: colors.primary, display: 'flex', alignItems: 'center', gap: 1 }}>
              <Building2 size={26} /><Typography sx={{ fontWeight: 700 }}>{companyName || 'Your logo'}</Typography>
            </Box>
          )}
        </Box>
        <Typography sx={{ fontSize: '0.75rem', color: colors.textMuted }}>
          Drop an image here or choose one. PNG, JPG, WebP or SVG up to 512 KB. Shown in the sidebar and on printed orders.
        </Typography>
        <Box sx={{ display: 'flex', gap: 1 }}>
          <Button size="small" variant="contained" startIcon={<ImagePlus size={15} />} disabled={busy} onClick={() => input.current?.click()}>
            {prefs.logoUrl ? 'Replace logo' : 'Upload logo'}
          </Button>
          {prefs.logoUrl && (
            <Button size="small" color="error" startIcon={<Trash2 size={15} />} disabled={busy} onClick={remove}>Remove</Button>
          )}
        </Box>
        <input ref={input} type="file" hidden accept="image/png,image/jpeg,image/webp,image/svg+xml" onChange={(e) => upload(e.target.files?.[0])} />
      </Box>

      <Box sx={{ p: 2, borderRadius: 3, border: `1px solid ${colors.border}`, bgcolor: colors.paper }}>
        <Typography sx={{ fontWeight: 650, fontSize: '0.875rem' }}>How your company&apos;s numbers look</Typography>
        <Typography sx={{ fontSize: '0.75rem', color: colors.textMuted, mb: 1.5 }}>
          From the Inventory and Preferences tabs ({prefs.currency} · {prefs.dateFormat} · {prefs.timezone}). Every page follows these.
        </Typography>
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(3, 1fr)' }, gap: 1.25 }}>
          {samples.map((s) => (
            <Box key={s.label} sx={{ p: 1.5, borderRadius: 2, bgcolor: fade(s.color, 0.07), border: `1px solid ${fade(s.color, 0.2)}` }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, color: s.color, mb: 0.5 }}>
                <s.icon size={15} /><Typography sx={{ fontSize: '0.75rem', fontWeight: 700 }}>{s.label}</Typography>
              </Box>
              <Typography sx={{ fontWeight: 750, fontSize: '1rem', fontVariantNumeric: 'tabular-nums' }}>{s.value}</Typography>
              <Typography sx={{ fontSize: '0.75rem', color: colors.textMuted }}>{s.sub}</Typography>
            </Box>
          ))}
        </Box>
      </Box>
    </Box>
  );
};

export default CompanyBrandCard;
