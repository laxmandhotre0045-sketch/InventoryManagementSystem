import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Box, Grid, Snackbar, Alert, Avatar, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, TextField, Tooltip, Typography,
} from '@mui/material';
import { Store, Users, DollarSign, ShoppingCart, Plus, Pencil, Archive, Phone, Mail, UserPlus } from 'lucide-react';
import { getPurchases } from '../api/purchaseApi';
import { getSuppliers, createSupplier, updateSupplier, archiveSupplier, getSupplierScorecards } from '../api/supplierApi';
import { gradeColor } from '../utils/supplierScore';
import DataTable from '../components/common/DataTable';
import ConfirmDialog from '../components/common/ConfirmDialog';
import { PageHeader, MetricCard } from '../components/ui';
import CustomFieldInputs from '../components/customFields/CustomFieldInputs';
import CustomFieldValue from '../components/customFields/CustomFieldValue';
import useCustomFields from '../hooks/useCustomFields';
import { useAuth } from '../auth/AuthContext';
import { P } from '../auth/permissions';
import { formatCustomValue, missingRequired } from '../utils/customFields';
import { formatDate } from '../utils/dates';
import { colors, fade } from '../theme/tokens';
import { formatCurrency as currency } from '../utils/currency';

const PALETTE = ['#2F6DB5', '#3C8C6A', '#D9822B', '#7E6CC4', '#3C9C9C', '#B45FA8', '#C1524A'];
const tint = (name) => PALETTE[[...(name || '?')].reduce((a, c) => a + c.charCodeAt(0), 0) % PALETTE.length];
const emptyForm = { supplierName: '', supplierCode: '', contactPerson: '', phone: '', email: '', address: '', taxNumber: '', notes: '' };

/**
 * Suppliers (F8 rework): the supplier list with contacts, your custom fields and spend from
 * purchases. Suppliers seen only on purchase invoices are listed too, ready to add.
 */
const SuppliersPage = () => {
  const { can } = useAuth();
  const canEdit = can(P.SUPPLIERS_EDIT);
  const { fields: customFields } = useCustomFields('SUPPLIER');
  const listFields = customFields.filter((f) => f.showInList);
  const navigate = useNavigate();
  const [scores, setScores] = useState({});
  const [suppliers, setSuppliers] = useState([]);
  const [purchases, setPurchases] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState(null); // { id?, form, custom }
  const [archiving, setArchiving] = useState(null);
  const [snack, setSnack] = useState({ open: false, message: '', severity: 'success' });
  const notify = (message, severity = 'success') => setSnack({ open: true, message, severity });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [sup, pur] = await Promise.all([
        getSuppliers(),
        getPurchases({ page: 0, size: 500, sortBy: 'purchaseDate', sortDir: 'desc' }).catch(() => ({ data: { content: [] } })),
      ]);
      setSuppliers(sup.filter((s) => s.status !== 'ARCHIVED'));
      setPurchases(pur.data?.content || []);
    } catch (err) {
      setSnack({ open: true, message: err.response?.data?.message || 'Failed to load suppliers', severity: 'error' });
    } finally {
      setLoading(false);
    }
  }, [setSnack]);
  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    getSupplierScorecards().then((list) => setScores(Object.fromEntries((list || []).map((s) => [s.id, s])))).catch(() => setScores({}));
  }, [suppliers]);

  const rows = useMemo(() => {
    const spend = new Map();
    purchases.forEach((p) => {
      const key = (p.supplierName || 'Unknown').trim().toLowerCase();
      const cur = spend.get(key) || { name: p.supplierName || 'Unknown', orders: 0, totalSpend: 0, lastDate: '' };
      cur.orders += 1;
      cur.totalSpend += Number(p.totalAmount || 0);
      if (!cur.lastDate || (p.purchaseDate && p.purchaseDate > cur.lastDate)) cur.lastDate = p.purchaseDate || cur.lastDate;
      spend.set(key, cur);
    });
    const out = suppliers.map((s) => {
      const k = s.supplierName.trim().toLowerCase();
      const st = spend.get(k) || { orders: 0, totalSpend: 0, lastDate: '' };
      spend.delete(k);
      return { ...s, key: `s${s.id}`, name: s.supplierName, orders: st.orders, totalSpend: st.totalSpend, lastDate: st.lastDate };
    });
    spend.forEach((st, k) => out.push({ key: `p${k}`, name: st.name, unlisted: true, ...st }));
    const q = search.trim().toLowerCase();
    return out
      .filter((r) => !q || [r.name, r.contactPerson, r.email, r.phone, r.supplierCode, r.taxNumber].some((v) => v && String(v).toLowerCase().includes(q)))
      .sort((a, b) => b.totalSpend - a.totalSpend || a.name.localeCompare(b.name));
  }, [suppliers, purchases, search]);

  const totalSpend = rows.reduce((s, x) => s + x.totalSpend, 0);
  const totalOrders = rows.reduce((s, x) => s + x.orders, 0);
  const unlisted = rows.filter((r) => r.unlisted).length;

  const open = (row) => setEditing(row?.id
    ? { id: row.id, form: { ...emptyForm, ...Object.fromEntries(Object.keys(emptyForm).map((k) => [k, row[k] ?? ''])) }, custom: row.customFields || {} }
    : { form: { ...emptyForm, supplierName: row?.name || '' }, custom: {} });

  const save = async () => {
    const { id, form, custom } = editing;
    if (!form.supplierName.trim()) { notify('Supplier name is required', 'error'); return; }
    const missing = missingRequired(customFields, custom);
    if (missing.length) { notify(`Please fill in: ${missing.join(', ')}`, 'error'); return; }
    const body = {
      ...form, supplierName: form.supplierName.trim(), status: 'ACTIVE',
      customFields: Object.fromEntries(customFields.map((f) => [f.key, custom[f.key] ?? ''])),
    };
    try {
      if (id) await updateSupplier(id, body); else await createSupplier(body);
      notify(id ? 'Supplier updated' : `${body.supplierName} added`);
      setEditing(null);
      load();
    } catch (err) {
      notify(err.response?.data?.message || 'Could not save the supplier', 'error');
    }
  };

  const columns = [
    {
      field: 'name', headerName: 'Supplier',
      render: (row) => (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
          <Avatar sx={{ width: 34, height: 34, fontSize: '0.875rem', fontWeight: 700, bgcolor: fade(tint(row.name), 0.14), color: tint(row.name) }}>
            {row.name.charAt(0).toUpperCase()}
          </Avatar>
          <Box sx={{ minWidth: 0 }}>
            <Box sx={{ fontWeight: 600, cursor: row.id ? 'pointer' : 'default', '&:hover': row.id ? { color: colors.primary, textDecoration: 'underline' } : {} }}
              onClick={() => row.id && navigate(`/suppliers/${row.id}`)}>{row.name}</Box>
            {row.unlisted
              ? <Chip size="small" label="Only on purchases" sx={{ height: 18, fontSize: '0.65rem', fontWeight: 700, bgcolor: fade(colors.warning, 0.12), color: colors.warning }} />
              : row.supplierCode && <Box sx={{ fontSize: '0.72rem', color: colors.textMuted }}>{row.supplierCode}</Box>}
          </Box>
        </Box>
      ),
    },
    {
      field: 'contactPerson', headerName: 'Contact',
      exportValue: (row) => [row.contactPerson, row.phone].filter(Boolean).join(' · '),
      render: (row) => (row.contactPerson || row.phone ? (
        <Box>
          {row.contactPerson && <Box sx={{ fontWeight: 500 }}>{row.contactPerson}</Box>}
          {row.phone && <Box sx={{ fontSize: '0.75rem', color: colors.textMuted, display: 'flex', alignItems: 'center', gap: 0.5 }}><Phone size={11} />{row.phone}</Box>}
        </Box>
      ) : <Box component="span" sx={{ color: colors.textMuted }}>—</Box>),
    },
    {
      field: 'email', headerName: 'Email',
      render: (row) => (row.email
        ? <Box component="a" href={`mailto:${row.email}`} sx={{ color: colors.primary, textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 0.5 }}><Mail size={12} />{row.email}</Box>
        : <Box component="span" sx={{ color: colors.textMuted }}>—</Box>),
    },
    { field: 'taxNumber', headerName: 'GSTIN', render: (row) => row.taxNumber || <Box component="span" sx={{ color: colors.textMuted }}>—</Box> },
    ...listFields.map((f) => ({
      field: `cf_${f.key}`, headerName: f.label,
      exportValue: (row) => formatCustomValue(f, row.customFields?.[f.key]),
      render: (row) => <CustomFieldValue field={f} value={row.customFields?.[f.key]} />,
    })),
    {
      field: 'score', headerName: 'Score', exportValue: (row) => scores[row.id]?.score ?? '',
      render: (row) => {
        const s = scores[row.id];
        if (!s || s.score == null) return <Box component="span" sx={{ color: colors.textMuted, fontSize: '0.75rem' }}>No orders yet</Box>;
        const c = gradeColor(s.grade);
        return (
          <Tooltip title={`On time ${s.onTimePct ?? '—'}% · filled ${s.fillRatePct ?? '—'}% · quality ${s.qualityPct ?? '—'}%`}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, cursor: 'pointer' }} onClick={() => navigate(`/suppliers/${row.id}`)}>
              <Box sx={{ width: 26, height: 26, borderRadius: 1.5, display: 'grid', placeItems: 'center', fontWeight: 800, fontSize: '0.8rem', bgcolor: fade(c, 0.14), color: c }}>{s.grade}</Box>
              <Box sx={{ fontSize: '0.75rem' }}><b>{s.score}</b><Box component="span" sx={{ color: colors.textMuted }}> · {s.onTimePct ?? '—'}% on time</Box></Box>
            </Box>
          </Tooltip>
        );
      },
    },
    { field: 'orders', headerName: 'Orders', align: 'right' },
    { field: 'totalSpend', headerName: 'Total Spend', align: 'right', exportValue: (row) => row.totalSpend, render: (row) => <Box component="span" sx={{ fontWeight: 600 }}>{currency(row.totalSpend)}</Box> },
    { field: 'lastDate', headerName: 'Last Order', render: (row) => (row.lastDate ? formatDate(row.lastDate) : <Box component="span" sx={{ color: colors.textMuted }}>—</Box>) },
  ];

  return (
    <Box>
      <PageHeader
        title="Suppliers"
        subtitle="Your vendors, their contacts and what you spend with each."
        icon={Store}
        breadcrumbs={[{ label: 'Procurement' }, { label: 'Suppliers' }]}
        actions={canEdit && <Button variant="contained" startIcon={<Plus size={17} />} onClick={() => open(null)}>Add supplier</Button>}
      />

      <Grid container spacing={2} sx={{ mb: 3 }}>
        <Grid item xs={12} sm={4}>
          <MetricCard loading={loading} icon={Users} title="Suppliers" value={suppliers.length} tone="primary"
            caption={unlisted ? `${unlisted} more seen only on purchases` : 'In your supplier list'} />
        </Grid>
        <Grid item xs={12} sm={4}>
          <MetricCard loading={loading} icon={DollarSign} title="Total Spend" value={currency(totalSpend)} tone="success" caption="Across all purchases" />
        </Grid>
        <Grid item xs={12} sm={4}>
          <MetricCard loading={loading} icon={ShoppingCart} title="Total Orders" value={totalOrders} tone="info" caption="Purchase records" />
        </Grid>
      </Grid>

      <DataTable
        columns={columns}
        rows={rows}
        rowKey="key"
        loading={loading}
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search name, contact, email, GSTIN…"
        exportFileName="suppliers"
        renderActions={canEdit ? (row) => (row.unlisted ? (
          <Tooltip title="Add to your supplier list"><IconButton size="small" onClick={() => open(row)} sx={{ color: colors.primary }}><UserPlus size={16} /></IconButton></Tooltip>
        ) : (
          <Box sx={{ display: 'flex' }}>
            <Tooltip title="Edit"><IconButton size="small" onClick={() => open(row)}><Pencil size={16} /></IconButton></Tooltip>
            <Tooltip title="Archive"><IconButton size="small" onClick={() => setArchiving(row)} sx={{ color: colors.textMuted }}><Archive size={16} /></IconButton></Tooltip>
          </Box>
        )) : undefined}
        emptyState={{
          icon: Store,
          title: 'No suppliers yet',
          description: canEdit ? 'Add your first supplier, or they appear automatically once you record purchases.' : 'Suppliers appear here once they are added.',
        }}
      />

      <Dialog open={!!editing} onClose={() => setEditing(null)} maxWidth="md" fullWidth PaperProps={{ sx: { borderRadius: 3 } }}>
        {editing && (
          <>
            <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}>
              <Avatar sx={{ width: 36, height: 36, fontWeight: 700, bgcolor: fade(tint(editing.form.supplierName), 0.14), color: tint(editing.form.supplierName), transition: 'all .3s' }}>
                {(editing.form.supplierName || '?').charAt(0).toUpperCase()}
              </Avatar>
              {editing.id ? 'Edit supplier' : 'New supplier'}
            </DialogTitle>
            <DialogContent>
              <Grid container spacing={2} sx={{ pt: 1 }}>
                {[
                  ['supplierName', 'Supplier name', 8, true], ['supplierCode', 'Code', 4], ['contactPerson', 'Contact person', 6], ['phone', 'Phone', 6],
                  ['email', 'Email', 6], ['taxNumber', 'GSTIN / tax no.', 6], ['address', 'Address', 12], ['notes', 'Notes', 12],
                ].map(([k, label, w, req]) => (
                  <Grid item xs={12} sm={w} key={k}>
                    <TextField label={label} fullWidth required={!!req} autoFocus={k === 'supplierName'} value={editing.form[k]}
                      multiline={k === 'address' || k === 'notes'} minRows={k === 'notes' ? 2 : undefined}
                      onChange={(e) => setEditing((ed) => ({ ...ed, form: { ...ed.form, [k]: e.target.value } }))} />
                  </Grid>
                ))}
              </Grid>
              <CustomFieldInputs fields={customFields} values={editing.custom}
                onChange={(k, v) => setEditing((ed) => ({ ...ed, custom: { ...ed.custom, [k]: v } }))} />
              {!customFields.length && can(P.SETTINGS_MANAGE) && (
                <Typography sx={{ fontSize: '0.75rem', color: colors.textMuted, mt: 2 }}>
                  Need more, like payment terms or a rating? Add your own fields in Settings → Custom Fields.
                </Typography>
              )}
            </DialogContent>
            <DialogActions sx={{ px: 3, pb: 2 }}>
              <Button onClick={() => setEditing(null)}>Cancel</Button>
              <Button variant="contained" onClick={save}>{editing.id ? 'Save changes' : 'Add supplier'}</Button>
            </DialogActions>
          </>
        )}
      </Dialog>

      <ConfirmDialog
        open={!!archiving}
        title={`Archive ${archiving?.name}?`}
        message="It leaves the supplier list. Past purchases keep their supplier name."
        confirmText="Archive"
        onCancel={() => setArchiving(null)}
        onConfirm={async () => {
          try { await archiveSupplier(archiving.id); notify(`${archiving.name} archived`); load(); } catch (e) { notify(e.response?.data?.message || 'Could not archive', 'error'); }
          setArchiving(null);
        }}
      />

      <Snackbar open={snack.open} autoHideDuration={4000} onClose={() => setSnack({ ...snack, open: false })} anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}>
        <Alert severity={snack.severity} variant="filled" onClose={() => setSnack({ ...snack, open: false })}>{snack.message}</Alert>
      </Snackbar>
    </Box>
  );
};

export default SuppliersPage;
