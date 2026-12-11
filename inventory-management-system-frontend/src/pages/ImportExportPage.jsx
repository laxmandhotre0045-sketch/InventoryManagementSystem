import { useState } from 'react';
import { Box, Grid, Card, Typography, Button, Alert, Snackbar } from '@mui/material';
import { keyframes } from '@mui/system';
import {
  Boxes, Truck, Warehouse, Upload, Download, FileSpreadsheet, Columns3, ListChecks, CheckCircle2, ArrowRight,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { P } from '../auth/permissions';
import { PageHeader } from '../components/ui';
import ImportWizard from '../components/dataio/ImportWizard';
import { downloadExport, downloadTemplate } from '../api/dataIoApi';
import { colors, fade } from '../theme/tokens';

const rise = keyframes`from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: none; }`;
const shimmer = keyframes`from { background-position: 0% 50%; } to { background-position: 200% 50%; }`;

const DATASETS = [
  {
    type: 'ITEMS', title: 'Items', icon: Boxes, color: '#3D74C4',
    text: 'Names, categories, units, prices, reorder points, barcodes, rack/shelf/bin and opening stock.',
    match: 'Matched by item code, then by name', view: P.COMPONENTS_VIEW, edit: P.COMPONENTS_EDIT,
  },
  {
    type: 'SUPPLIERS', title: 'Suppliers', icon: Truck, color: '#7E6CC4',
    text: 'Supplier names, contact person, phone, email, address and GSTIN.',
    match: 'Matched by supplier code, then by name', view: P.SUPPLIERS_VIEW, edit: P.SUPPLIERS_EDIT,
  },
  {
    type: 'STOCK', title: 'Stock by location', icon: Warehouse, color: '#3C8C6A',
    text: 'Set the quantity of each item at each location: opening balances or a stock take done on paper.',
    match: 'Differences go to the Stock Ledger', view: P.COMPONENTS_VIEW, edit: P.STOCK_ADJUST,
  },
];

const FLOW = [
  { icon: FileSpreadsheet, title: 'Upload', text: 'Excel or CSV, from any system' },
  { icon: Columns3, title: 'Match columns', text: 'Matched for you; change any' },
  { icon: ListChecks, title: 'Check', text: 'See every row before saving' },
  { icon: CheckCircle2, title: 'Import', text: 'Valid rows saved; errors skipped' },
];

const ImportExportPage = () => {
  const { can } = useAuth();
  const [active, setActive] = useState(null);
  const [busy, setBusy] = useState('');
  const [toast, setToast] = useState('');
  const [error, setError] = useState('');

  const run = async (key, fn) => {
    setBusy(key);
    setError('');
    try {
      await fn();
    } catch {
      setError('Download failed. Try again.');
    } finally {
      setBusy('');
    }
  };

  return (
    <Box>
      <PageHeader
        title="Import / Export"
        subtitle="Bring in your items, suppliers and stock from Excel, or take everything out, in a few clicks"
        icon={FileSpreadsheet}
        breadcrumbs={[{ label: 'Home', href: '/dashboard' }, { label: 'Import / Export' }]}
      />
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      <Card sx={{
        p: 2.5, mb: 2.5, position: 'relative', overflow: 'hidden',
        background: `linear-gradient(110deg, ${fade('#3D74C4', 0.1)}, ${fade('#7E6CC4', 0.08)}, ${fade('#3C8C6A', 0.1)}, ${fade('#3D74C4', 0.1)})`,
        backgroundSize: '200% 100%', animation: `${shimmer} 12s linear infinite`,
      }}>
        <Typography sx={{ fontWeight: 700, mb: 0.5 }}>Moving from Excel, Tally or another inventory app?</Typography>
        <Typography sx={{ fontSize: '0.8125rem', color: colors.textSecondary, mb: 2 }}>
          Export your list from the old system and upload it as it is: column names like &quot;SKU&quot;, &quot;Qty&quot;, &quot;Rate&quot; or &quot;GSTIN&quot; are recognised.
        </Typography>
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr 1fr', md: 'repeat(4, 1fr)' }, gap: 1.5 }}>
          {FLOW.map((f, i) => (
            <Box key={f.title} sx={{ display: 'flex', alignItems: 'center', gap: 1.25, animation: `${rise} .5s ease both`, animationDelay: `${i * 0.1}s` }}>
              <Box sx={{ width: 40, height: 40, borderRadius: '50%', display: 'grid', placeItems: 'center', bgcolor: colors.paper, border: `1px solid ${colors.border}`, color: colors.primary, flexShrink: 0, position: 'relative' }}>
                <f.icon size={18} />
                <Box sx={{ position: 'absolute', top: -4, right: -4, width: 18, height: 18, borderRadius: '50%', bgcolor: colors.primary, color: '#fff', fontSize: 10, fontWeight: 700, display: 'grid', placeItems: 'center' }}>{i + 1}</Box>
              </Box>
              <Box sx={{ minWidth: 0 }}>
                <Typography sx={{ fontSize: '0.8125rem', fontWeight: 650 }}>{f.title}</Typography>
                <Typography sx={{ fontSize: '0.75rem', color: colors.textMuted }}>{f.text}</Typography>
              </Box>
              {i < FLOW.length - 1 && <ArrowRight size={16} color={colors.textMuted} style={{ marginLeft: 'auto', flexShrink: 0 }} />}
            </Box>
          ))}
        </Box>
      </Card>

      <Grid container spacing={2}>
        {DATASETS.map((d, i) => {
          const canView = can(d.view);
          const canEdit = can(d.edit);
          return (
            <Grid item xs={12} md={4} key={d.type}>
              <Card sx={{
                p: 0, height: '100%', display: 'flex', flexDirection: 'column', overflow: 'hidden',
                animation: `${rise} .5s ease both`, animationDelay: `${0.15 + i * 0.08}s`,
                transition: 'transform .2s, box-shadow .2s', '&:hover': { transform: 'translateY(-3px)', boxShadow: `0 18px 36px -20px ${fade(d.color, 0.7)}` },
              }}>
                <Box sx={{ p: 2.5, pb: 2, background: `linear-gradient(135deg, ${fade(d.color, 0.18)}, transparent 80%)`, position: 'relative' }}>
                  <Box sx={{ position: 'absolute', right: -18, top: -18, color: fade(d.color, 0.12) }}><d.icon size={120} /></Box>
                  <Box sx={{ width: 46, height: 46, borderRadius: 2.5, display: 'grid', placeItems: 'center', bgcolor: d.color, color: '#fff', boxShadow: `0 8px 18px -8px ${d.color}`, mb: 1.5 }}>
                    <d.icon size={22} />
                  </Box>
                  <Typography sx={{ fontWeight: 700, fontSize: '1.125rem' }}>{d.title}</Typography>
                  <Typography sx={{ fontSize: '0.8125rem', color: colors.textSecondary, mt: 0.5, minHeight: 40 }}>{d.text}</Typography>
                  <Typography sx={{ fontSize: '0.75rem', color: d.color, fontWeight: 600, mt: 1 }}>{d.match}</Typography>
                </Box>
                <Box sx={{ p: 2, pt: 1.5, mt: 'auto', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1 }}>
                  <Button variant="contained" startIcon={<Upload size={15} />} disabled={!canEdit} onClick={() => setActive(d)}
                    sx={{ gridColumn: '1 / -1', bgcolor: d.color, '&:hover': { bgcolor: d.color, filter: 'brightness(1.08)' } }}>
                    Import {d.title.toLowerCase()}
                  </Button>
                  <Button variant="outlined" size="small" startIcon={<Download size={14} />} disabled={!canView || busy === `e-${d.type}`}
                    onClick={() => run(`e-${d.type}`, () => downloadExport(d.type))}>
                    {busy === `e-${d.type}` ? 'Preparing…' : 'Export Excel'}
                  </Button>
                  <Button variant="text" size="small" startIcon={<FileSpreadsheet size={14} />} disabled={busy === `t-${d.type}`}
                    onClick={() => run(`t-${d.type}`, () => downloadTemplate(d.type))}>
                    Template
                  </Button>
                </Box>
              </Card>
            </Grid>
          );
        })}
      </Grid>

      <ImportWizard open={!!active} dataset={active} onClose={() => setActive(null)}
        onImported={(r) => setToast(`${r.creates} added, ${r.updates} updated`)} />
      <Snackbar open={!!toast} autoHideDuration={4000} onClose={() => setToast('')} message={toast} />
    </Box>
  );
};

export default ImportExportPage;
