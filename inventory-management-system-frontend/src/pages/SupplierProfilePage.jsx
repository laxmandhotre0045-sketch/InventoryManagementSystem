import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Alert, Avatar, Box, Button, Card, Chip, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, IconButton, Rating,
  Skeleton, Snackbar, Switch, TextField, Tooltip, Typography,
} from '@mui/material';
import { keyframes } from '@mui/system';
import {
  ArrowLeft, Clock, PackageCheck, ShieldCheck, Truck, Wallet, Phone, Mail, Globe, MapPin, Plus, Pencil, Trash2, Star, Receipt,
  ClipboardList, Undo2, TrendingUp, TrendingDown, Minus, Handshake,
} from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip as RTooltip, CartesianGrid, Legend, LineChart, Line } from 'recharts';
import {
  addSupplierContact, deleteSupplierContact, getSupplierProfile, saveSupplierTerms, updateSupplierContact,
} from '../api/supplierApi';
import { useAuth } from '../auth/AuthContext';
import { P } from '../auth/permissions';
import ProgressRing from '../components/ui/ProgressRing';
import { AnimatedNumber } from '../components/ui';
import { formatCurrency } from '../utils/currency';
import { formatDate, formatShortDate } from '../utils/dates';
import { gradeColor } from '../utils/supplierScore';
import { colors, fade } from '../theme/tokens';

const rise = keyframes`from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; }`;
const errText = (e) => e?.response?.data?.message || 'Something went wrong';
const money = (v) => formatCurrency(Number(v || 0));
const short = (v) => {
  const n = Number(v || 0);
  if (n >= 1e5) return `${(n / 1e5).toFixed(1)}L`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(0)}k`;
  return String(Math.round(n));
};
const PO_COLORS = { RECEIVED: '#3C8C6A', PARTIAL: '#C98A2E', SENT: '#3466B5', APPROVED: '#7E6CC4', DRAFT: '#7B8494', CANCELLED: '#C1524A' };

const Panel = ({ title, icon: Icon, action, children, delay = 0, sx }) => (
  <Card sx={{ p: 2.25, animation: `${rise} .45s ease both`, animationDelay: `${delay}s`, minWidth: 0, ...sx }}>
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1.5 }}>
      {Icon && <Icon size={17} color={colors.primary} />}
      <Typography sx={{ fontWeight: 750, flex: 1 }}>{title}</Typography>
      {action}
    </Box>
    {children}
  </Card>
);

const Meter = ({ label, value, icon: Icon, hint, delay }) => {
  const c = value == null ? colors.textMuted : value >= 90 ? colors.success : value >= 75 ? '#3466B5' : value >= 60 ? colors.warning : colors.danger;
  return (
    <Card sx={{ p: 2, flex: '1 1 180px', animation: `${rise} .45s ease both`, animationDelay: `${delay}s`, display: 'flex', alignItems: 'center', gap: 2 }}>
      <ProgressRing value={value ?? 0} size={64} stroke={7} color={c} label={value == null ? '—' : `${Math.round(value)}%`} />
      <Box sx={{ minWidth: 0 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}><Icon size={14} color={c} /><Typography sx={{ fontWeight: 700, fontSize: '0.875rem' }}>{label}</Typography></Box>
        <Typography sx={{ fontSize: '0.72rem', color: colors.textMuted }}>{hint}</Typography>
      </Box>
    </Card>
  );
};

const Spark = ({ points, color }) => (
  <Box sx={{ width: 90, height: 28 }}>
    <ResponsiveContainer>
      <LineChart data={points.map((p) => ({ v: Number(p.price) }))}>
        <Line type="monotone" dataKey="v" stroke={color} strokeWidth={2} dot={false} isAnimationActive={false} />
        <YAxis hide domain={['dataMin', 'dataMax']} />
      </LineChart>
    </ResponsiveContainer>
  </Box>
);

const TermsDialog = ({ open, s, onClose, onSaved }) => {
  const [f, setF] = useState({});
  const [err, setErr] = useState('');
  useEffect(() => {
    if (open) {
      setErr('');
      setF({ paymentTermsDays: s.paymentTermsDays ?? '', creditLimit: s.creditLimit ?? '', website: s.website || '', city: s.city || '', rating: s.rating || 0, tags: s.tags || '' });
    }
  }, [open, s]);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const save = () => saveSupplierTerms(s.id, {
    paymentTermsDays: f.paymentTermsDays === '' ? null : Number(f.paymentTermsDays), creditLimit: f.creditLimit === '' ? null : Number(f.creditLimit),
    website: f.website, city: f.city, rating: f.rating || null, tags: f.tags,
  }).then(onSaved).catch((e) => setErr(errText(e)));
  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>Terms & profile</DialogTitle>
      <DialogContent>
        <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1.5, mt: 1 }}>
          <TextField size="small" type="number" label="Payment terms (days)" value={f.paymentTermsDays ?? ''} onChange={set('paymentTermsDays')} helperText="e.g. 30 = pay within 30 days" />
          <TextField size="small" type="number" label="Credit limit" value={f.creditLimit ?? ''} onChange={set('creditLimit')} helperText=" " />
          <TextField size="small" label="City" value={f.city || ''} onChange={set('city')} />
          <TextField size="small" label="Website" value={f.website || ''} onChange={set('website')} />
          <TextField size="small" label="Tags" placeholder="Authorised distributor, Local" value={f.tags || ''} onChange={set('tags')} sx={{ gridColumn: '1 / -1' }} helperText="Comma separated" />
        </Box>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mt: 1 }}>
          <Typography sx={{ fontSize: '0.875rem' }}>Your rating</Typography>
          <Rating value={Number(f.rating) || 0} onChange={(_, v) => setF((x) => ({ ...x, rating: v || 0 }))} />
        </Box>
        {err && <Alert severity="error" sx={{ mt: 2 }}>{err}</Alert>}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}><Button onClick={onClose}>Cancel</Button><Button variant="contained" onClick={save}>Save</Button></DialogActions>
    </Dialog>
  );
};

const ContactDialog = ({ edit, supplierId, onClose, onSaved }) => {
  const [f, setF] = useState({});
  const [err, setErr] = useState('');
  useEffect(() => { if (edit) { setErr(''); setF({ name: edit.name || '', role: edit.role || '', phone: edit.phone || '', email: edit.email || '', primary: !!edit.isPrimary }); } }, [edit]);
  if (!edit) return null;
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const save = () => (edit.id ? updateSupplierContact(supplierId, edit.id, f) : addSupplierContact(supplierId, f)).then(onSaved).catch((e) => setErr(errText(e)));
  return (
    <Dialog open onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle>{edit.id ? 'Edit contact' : 'Add contact'}</DialogTitle>
      <DialogContent>
        <Box sx={{ display: 'grid', gap: 1.5, mt: 1 }}>
          <TextField size="small" label="Name" value={f.name || ''} onChange={set('name')} autoFocus />
          <TextField size="small" label="Role" placeholder="Sales, Accounts, Logistics…" value={f.role || ''} onChange={set('role')} />
          <TextField size="small" label="Phone" value={f.phone || ''} onChange={set('phone')} />
          <TextField size="small" label="Email" value={f.email || ''} onChange={set('email')} />
          <FormControlLabel control={<Switch checked={!!f.primary} onChange={(e) => setF((x) => ({ ...x, primary: e.target.checked }))} />} label="Main contact" />
        </Box>
        {err && <Alert severity="error" sx={{ mt: 2 }}>{err}</Alert>}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}><Button onClick={onClose}>Cancel</Button><Button variant="contained" onClick={save} disabled={!f.name?.trim()}>Save</Button></DialogActions>
    </Dialog>
  );
};

/** One supplier in depth (F22): scorecard, spend, price list, orders, invoices, returns, contacts, terms. */
const SupplierProfilePage = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { can } = useAuth();
  const canEdit = can(P.SUPPLIERS_EDIT);
  const [d, setD] = useState(null);
  const [terms, setTerms] = useState(false);
  const [contact, setContact] = useState(null);
  const [toast, setToast] = useState('');

  const load = useCallback(() => getSupplierProfile(id).then(setD).catch((e) => setD({ error: errText(e) })), [id]);
  useEffect(() => { load(); }, [load]);

  if (d?.error) return <Alert severity="error" action={<Button onClick={() => navigate('/suppliers')}>Back</Button>}>{d.error}</Alert>;
  if (!d) return <Skeleton variant="rounded" height={520} />;
  const { supplier: s, score: sc } = d;
  const gc = gradeColor(sc.grade);
  const spend = d.spend.map((m) => ({ ...m, label: new Date(`${m.month}-01T00:00:00`).toLocaleDateString(undefined, { month: 'short' }), invoiced: Number(m.invoiced), ordered: Number(m.ordered) }));
  const tags = (s.tags || '').split(',').map((t) => t.trim()).filter(Boolean);

  return (
    <Box>
      {/* ---- hero ---- */}
      <Card sx={{ p: 0, mb: 2, overflow: 'hidden', animation: `${rise} .4s ease both` }}>
        <Box sx={{ p: 2.5, display: 'flex', gap: 2.5, alignItems: 'center', flexWrap: 'wrap', background: `linear-gradient(120deg, ${fade(gc, 0.12)}, transparent 70%)` }}>
          <IconButton onClick={() => navigate('/suppliers')} sx={{ border: `1px solid ${colors.border}` }}><ArrowLeft size={18} /></IconButton>
          <Avatar sx={{ width: 60, height: 60, fontSize: '1.5rem', fontWeight: 800, bgcolor: fade(colors.primary, 0.12), color: colors.primary }}>{s.supplierName.charAt(0)}</Avatar>
          <Box sx={{ flex: 1, minWidth: 260 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
              {s.supplierCode && <Typography sx={{ fontSize: '0.8125rem', fontWeight: 700, color: colors.primary }}>{s.supplierCode}</Typography>}
              {s.rating > 0 && <Rating size="small" value={s.rating} readOnly />}
              {tags.map((t) => <Chip key={t} size="small" label={t} sx={{ height: 20, fontSize: '0.68rem', fontWeight: 600 }} />)}
            </Box>
            <Typography sx={{ fontSize: '1.6rem', fontWeight: 750, lineHeight: 1.2 }}>{s.supplierName}</Typography>
            <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap', mt: 0.75, fontSize: '0.8125rem', color: colors.textSecondary }}>
              {s.city && <span><MapPin size={13} style={{ verticalAlign: -2 }} /> {s.city}</span>}
              {s.taxNumber && <span>GSTIN {s.taxNumber}</span>}
              {s.paymentTermsDays != null && <span><Handshake size={13} style={{ verticalAlign: -2 }} /> Pay in {s.paymentTermsDays} days</span>}
              {s.creditLimit != null && <span>Credit {money(s.creditLimit)}</span>}
              {s.website && <a href={s.website} target="_blank" rel="noreferrer" style={{ color: colors.primary }}><Globe size={13} style={{ verticalAlign: -2 }} /> {s.website.replace(/^https?:\/\//, '')}</a>}
            </Box>
            {canEdit && <Button size="small" startIcon={<Pencil size={14} />} sx={{ mt: 1 }} onClick={() => setTerms(true)}>Terms & profile</Button>}
          </Box>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
            <Box sx={{ width: 96, height: 96, borderRadius: 4, display: 'grid', placeItems: 'center', bgcolor: fade(gc, 0.14), border: `2px solid ${fade(gc, 0.4)}` }}>
              <Box sx={{ textAlign: 'center' }}>
                <Typography sx={{ fontSize: '2.4rem', fontWeight: 900, color: gc, lineHeight: 1 }}>{sc.grade || '–'}</Typography>
                <Typography sx={{ fontSize: '0.72rem', fontWeight: 700, color: gc }}>{sc.score != null ? `${sc.score} / 100` : 'no score'}</Typography>
              </Box>
            </Box>
            <Box sx={{ maxWidth: 170 }}>
              <Typography sx={{ fontWeight: 750 }}>Supplier score</Typography>
              <Typography sx={{ fontSize: '0.72rem', color: colors.textMuted }}>On time 50% · filled 30% · not returned 20%, last 12 months</Typography>
            </Box>
          </Box>
        </Box>
      </Card>

      <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap', mb: 2 }}>
        <Meter icon={Clock} label="On time" value={sc.onTimePct} delay={0.05} hint={`${sc.ordersReceived} orders received${sc.lateOrders ? ` · ${sc.lateOrders} open and late` : ''}`} />
        <Meter icon={PackageCheck} label="Fill rate" value={sc.fillRatePct} delay={0.1} hint="Units received of units ordered" />
        <Meter icon={ShieldCheck} label="Quality" value={sc.qualityPct} delay={0.15} hint={`${sc.unitsReturned} units sent back`} />
        <Card sx={{ p: 2, flex: '1 1 180px', animation: `${rise} .45s ease both`, animationDelay: '.2s' }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}><Wallet size={14} color={colors.success} /><Typography sx={{ fontWeight: 700, fontSize: '0.875rem' }}>Spend, 12 months</Typography></Box>
          <Typography sx={{ fontSize: '1.4rem', fontWeight: 800, color: colors.success }}><AnimatedNumber value={Number(sc.spend12m)} format={money} /></Typography>
          <Typography sx={{ fontSize: '0.72rem', color: colors.textMuted }}>{sc.invoices12m} invoices · {sc.avgLeadDays != null ? `${sc.avgLeadDays} d average lead time` : 'no lead time yet'}</Typography>
        </Card>
      </Box>

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0,1fr)', lg: 'minmax(0,1.6fr) minmax(0,1fr)' }, gap: 2, mb: 2 }}>
        <Panel title="Spend by month" icon={TrendingUp} delay={0.1}>
          <Box sx={{ height: 220 }}>
            <ResponsiveContainer>
              <BarChart data={spend} margin={{ left: -6, right: 6, top: 6 }}>
                <CartesianGrid vertical={false} stroke={colors.border} strokeDasharray="3 3" />
                <XAxis dataKey="label" tick={{ fontSize: 10, fill: colors.textMuted }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 10, fill: colors.textMuted }} axisLine={false} tickLine={false} width={48} tickFormatter={short} />
                <RTooltip formatter={(v, n) => [money(v), n]} cursor={{ fill: fade(colors.primary, 0.06) }} />
                <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="invoiced" name="Invoiced" fill="#3C8C6A" radius={[4, 4, 0, 0]} maxBarSize={18} animationDuration={1000} />
                <Bar dataKey="ordered" name="Ordered (POs)" fill="#3466B5" radius={[4, 4, 0, 0]} maxBarSize={18} animationDuration={1200} />
              </BarChart>
            </ResponsiveContainer>
          </Box>
        </Panel>
        <Panel title="Contacts" icon={Phone} delay={0.15}
          action={canEdit && <Button size="small" startIcon={<Plus size={14} />} onClick={() => setContact({})}>Add</Button>}>
          {d.contacts.length === 0 && !s.contactPerson && <Typography sx={{ fontSize: '0.8125rem', color: colors.textMuted }}>No contacts yet.</Typography>}
          {d.contacts.length === 0 && s.contactPerson && (
            <Box sx={{ fontSize: '0.8125rem' }}><b>{s.contactPerson}</b><br />{s.phone} {s.email && `· ${s.email}`}</Box>
          )}
          {d.contacts.map((c) => (
            <Box key={c.id} sx={{ display: 'flex', gap: 1.25, py: 1, borderTop: `1px solid ${colors.border}`, alignItems: 'center' }}>
              <Avatar sx={{ width: 34, height: 34, fontSize: '0.8rem', fontWeight: 700, bgcolor: fade(colors.primary, 0.1), color: colors.primary }}>{c.name.charAt(0)}</Avatar>
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography noWrap sx={{ fontSize: '0.8125rem', fontWeight: 700 }}>
                  {c.name} {c.isPrimary && <Star size={12} fill={colors.warning} color={colors.warning} style={{ verticalAlign: -1 }} />}
                  {c.role && <span style={{ fontWeight: 500, color: colors.textMuted }}> · {c.role}</span>}
                </Typography>
                <Box sx={{ display: 'flex', gap: 1.5, fontSize: '0.75rem' }}>
                  {c.phone && <a href={`tel:${c.phone}`} style={{ color: colors.textSecondary }}><Phone size={11} /> {c.phone}</a>}
                  {c.email && <a href={`mailto:${c.email}`} style={{ color: colors.textSecondary }}><Mail size={11} /> {c.email}</a>}
                </Box>
              </Box>
              {canEdit && <IconButton size="small" onClick={() => setContact(c)}><Pencil size={14} /></IconButton>}
              {canEdit && <IconButton size="small" onClick={() => deleteSupplierContact(s.id, c.id).then(() => { setToast('Contact removed'); load(); })}><Trash2 size={14} /></IconButton>}
            </Box>
          ))}
        </Panel>
      </Box>

      <Panel title={`Price list · ${d.priceList.length} items bought`} icon={Receipt} delay={0.2} sx={{ mb: 2 }}>
        {d.priceList.length === 0 ? <Typography sx={{ fontSize: '0.8125rem', color: colors.textMuted }}>Nothing bought from this supplier yet.</Typography> : (
          <Box sx={{ overflowX: 'auto' }}>
            <Box sx={{ minWidth: 820 }}>
              <Box sx={{ display: 'grid', gridTemplateColumns: 'minmax(0,2fr) 100px 140px 170px 110px 80px', gap: 1, px: 1, py: 0.75, fontSize: '0.7rem', fontWeight: 700, color: colors.textMuted }}>
                <span>ITEM</span><span style={{ textAlign: 'right' }}>LAST PRICE</span><span style={{ textAlign: 'center' }}>TREND</span>
                <span style={{ textAlign: 'right' }}>LOW – HIGH</span><span style={{ textAlign: 'right' }}>BOUGHT</span><span style={{ textAlign: 'right' }}>LAST</span>
              </Box>
              {d.priceList.map((p) => {
                const ch = Number(p.changePct || 0);
                const c = ch > 0.5 ? colors.danger : ch < -0.5 ? colors.success : colors.textMuted;
                const Icon = ch > 0.5 ? TrendingUp : ch < -0.5 ? TrendingDown : Minus;
                return (
                  <Box key={p.componentId} sx={{ display: 'grid', gridTemplateColumns: 'minmax(0,2fr) 100px 140px 170px 110px 80px', gap: 1, px: 1, py: 0.9, alignItems: 'center',
                    borderTop: `1px solid ${colors.border}`, fontSize: '0.8125rem', '&:hover': { bgcolor: fade(colors.primary, 0.03) } }}>
                    <Box sx={{ minWidth: 0, cursor: 'pointer' }} onClick={() => navigate(`/components/${p.componentId}`)}>
                      <Typography noWrap sx={{ fontSize: '0.8125rem', fontWeight: 650 }}>
                        {p.name} {p.preferred && <Tooltip title="Preferred supplier for this item"><Star size={12} fill={colors.warning} color={colors.warning} style={{ verticalAlign: -1 }} /></Tooltip>}
                      </Typography>
                      <Typography sx={{ fontSize: '0.7rem', color: colors.textMuted }}>{p.itemCode}</Typography>
                    </Box>
                    <Box sx={{ textAlign: 'right', fontWeight: 700 }}>{money(p.lastPrice)}</Box>
                    <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 0.5 }}>
                      <Spark points={p.trend} color={c} />
                      <Typography sx={{ fontSize: '0.7rem', fontWeight: 700, color: c, display: 'flex', alignItems: 'center' }}><Icon size={12} />{Math.abs(ch)}%</Typography>
                    </Box>
                    <Box sx={{ textAlign: 'right', fontSize: '0.75rem', color: colors.textSecondary }}>{money(p.minPrice)} – {money(p.maxPrice)}</Box>
                    <Box sx={{ textAlign: 'right', fontSize: '0.75rem' }}>{p.totalQty.toLocaleString()} {p.unit || ''} <span style={{ color: colors.textMuted }}>· {p.timesBought}×</span></Box>
                    <Box sx={{ textAlign: 'right', fontSize: '0.75rem', color: colors.textMuted }}>{formatShortDate(p.lastBought)}</Box>
                  </Box>
                );
              })}
            </Box>
          </Box>
        )}
      </Panel>

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0,1fr)', lg: 'repeat(3, minmax(0,1fr))' }, gap: 2 }}>
        <Panel title="Purchase orders" icon={ClipboardList} delay={0.25}>
          {d.orders.length === 0 && <Typography sx={{ fontSize: '0.8125rem', color: colors.textMuted }}>No orders.</Typography>}
          {d.orders.map((o) => {
            const late = o.receivedAt && o.expectedDate && o.receivedAt.slice(0, 10) > o.expectedDate;
            return (
              <Box key={o.id} onClick={() => navigate(`/purchase-orders?po=${o.id}`)} sx={{ display: 'flex', alignItems: 'center', gap: 1, py: 0.75, borderTop: `1px solid ${colors.border}`, cursor: 'pointer' }}>
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography sx={{ fontSize: '0.8125rem', fontWeight: 650 }}>{o.poNumber}</Typography>
                  <Typography sx={{ fontSize: '0.7rem', color: late ? colors.danger : colors.textMuted }}>
                    {formatDate(o.orderDate)}{o.receivedAt ? ` → ${formatShortDate(o.receivedAt)}${late ? ' (late)' : ''}` : ''}
                  </Typography>
                </Box>
                <Chip size="small" label={o.status.toLowerCase()} sx={{ height: 20, fontSize: '0.66rem', fontWeight: 700, bgcolor: fade(PO_COLORS[o.status] || '#7B8494', 0.12), color: PO_COLORS[o.status] || '#7B8494' }} />
                <Typography sx={{ fontSize: '0.8125rem', fontWeight: 700, width: 90, textAlign: 'right' }}>{money(o.total)}</Typography>
              </Box>
            );
          })}
        </Panel>
        <Panel title="Invoices" icon={Receipt} delay={0.3}>
          {d.invoices.length === 0 && <Typography sx={{ fontSize: '0.8125rem', color: colors.textMuted }}>No invoices.</Typography>}
          {d.invoices.map((i) => (
            <Box key={i.id} sx={{ display: 'flex', alignItems: 'center', gap: 1, py: 0.75, borderTop: `1px solid ${colors.border}` }}>
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography noWrap sx={{ fontSize: '0.8125rem', fontWeight: 650 }}>{i.invoiceNumber || `#${i.id}`}</Typography>
                <Typography sx={{ fontSize: '0.7rem', color: colors.textMuted }}>{formatDate(i.purchaseDate)}</Typography>
              </Box>
              <Typography sx={{ fontSize: '0.8125rem', fontWeight: 700 }}>{money(i.total)}</Typography>
            </Box>
          ))}
        </Panel>
        <Panel title="Returns & preferred items" icon={Undo2} delay={0.35}>
          {d.returns.length === 0 && <Typography sx={{ fontSize: '0.8125rem', color: colors.textMuted, mb: 1 }}>Nothing sent back. 👍</Typography>}
          {d.returns.map((r) => (
            <Box key={r.id} sx={{ display: 'flex', gap: 1, py: 0.75, borderTop: `1px solid ${colors.border}`, fontSize: '0.8125rem' }}>
              <Box sx={{ flex: 1 }}><b>{r.returnNumber}</b> <span style={{ color: colors.textMuted }}>· {r.reason?.toLowerCase().replace(/_/g, ' ')}</span></Box>
              <span>{r.quantity} units</span>
            </Box>
          ))}
          <Typography sx={{ fontSize: '0.75rem', fontWeight: 700, color: colors.textMuted, mt: 1.5, mb: 0.5 }}>PREFERRED SUPPLIER FOR</Typography>
          {d.preferredFor.length === 0 && <Typography sx={{ fontSize: '0.8125rem', color: colors.textMuted }}>No items.</Typography>}
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>
            {d.preferredFor.map((c) => (
              <Chip key={c.id} size="small" icon={<Truck size={12} />} label={c.name} onClick={() => navigate(`/components/${c.id}`)}
                sx={{ color: c.quantity <= c.minimumQuantity ? colors.danger : undefined, '& svg': { color: 'inherit' } }} />
            ))}
          </Box>
        </Panel>
      </Box>

      <TermsDialog open={terms} s={s} onClose={() => setTerms(false)} onSaved={() => { setTerms(false); setToast('Saved'); load(); }} />
      <ContactDialog edit={contact} supplierId={s.id} onClose={() => setContact(null)} onSaved={() => { setContact(null); setToast('Contact saved'); load(); }} />
      <Snackbar open={!!toast} autoHideDuration={3000} onClose={() => setToast('')} message={toast} anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }} />
    </Box>
  );
};

export default SupplierProfilePage;
