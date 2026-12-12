import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert, Box, Button, Chip, CircularProgress, Dialog, DialogActions, DialogContent, IconButton, Skeleton, Switch, TextField, Tooltip, Typography,
} from '@mui/material';
import { keyframes } from '@mui/system';
import {
  DatabaseBackup, CloudUpload, Download, RotateCcw, Trash2, ShieldCheck, ShieldAlert, Clock, CalendarClock, HardDrive, Layers,
  CheckCircle2, AlertTriangle, Hand, Bot, LifeBuoy, Upload, Sparkles,
} from 'lucide-react';
import {
  createBackup, deleteBackup, downloadBackup, getBackups, restoreBackup, uploadBackup, verifyBackup,
} from '../../api/backupApi';
import { updateSettings } from '../../api/settingsApi';
import { formatDateTime } from '../../utils/dates';
import { colors, fade } from '../../theme/tokens';
import ConfirmDialog from '../common/ConfirmDialog';

const rise = keyframes`from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; }`;
const sweep = keyframes`from { transform: translateX(-100%); } to { transform: translateX(250%); }`;
const spin = keyframes`to { transform: rotate(360deg); }`;

const KIND = {
  MANUAL: { label: 'Manual', color: '#2F6DB5', icon: Hand },
  AUTO: { label: 'Automatic', color: '#3C8C6A', icon: Bot },
  SAFETY: { label: 'Safety copy', color: '#C08536', icon: LifeBuoy },
  UPLOADED: { label: 'Uploaded', color: '#7E6CC4', icon: Upload },
};
const FREQUENCIES = [['daily', 'Every day'], ['weekly', 'Every week'], ['monthly', 'Every month']];
const RETENTION = [7, 30, 90, 365];
const BAR_COLORS = ['#2F6DB5', '#3C8C6A', '#C08536', '#7E6CC4', '#3C9C9C', '#C1524A', '#5B7DB1', '#8A9A3B'];

const bytes = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : n >= 1024 ? `${Math.round(n / 1024)} KB` : `${n} B`);
const tableLabel = (t) => t.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
/** When the next automatic backup runs: the server checks every 15 minutes. */
const until = (v) => (!v ? 'off' : new Date(v).getTime() <= Date.now() + 60000 ? 'within 15 min' : ago(v));
const ago = (v) => {
  if (!v) return 'never';
  const s = (Date.now() - new Date(v).getTime()) / 1000;
  if (s < 0) {
    const m = Math.round(-s / 60);
    return m < 60 ? `in ${Math.max(1, m)} min` : m < 1440 ? `in ${Math.round(m / 60)} h` : `in ${Math.round(m / 1440)} days`;
  }
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} days ago`;
};

const Stat = ({ icon: Icon, label, value, hint }) => (
  <Box sx={{ flex: '1 1 160px', p: 1.5, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,.1)', border: '1px solid rgba(255,255,255,.14)' }}>
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, opacity: 0.8, fontSize: '0.72rem', fontWeight: 700, letterSpacing: '.04em' }}>
      <Icon size={13} /> {label}
    </Box>
    <Typography sx={{ fontSize: '1.15rem', fontWeight: 800, mt: 0.5 }}>{value}</Typography>
    {hint && <Typography sx={{ fontSize: '0.72rem', opacity: 0.75 }}>{hint}</Typography>}
  </Box>
);

/** Settings → Backup (E5): take, schedule, verify, download and restore company backups. */
const BackupCenter = ({ notify }) => {
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [checks, setChecks] = useState({});
  const [restoreTarget, setRestoreTarget] = useState(null);
  const [confirmText, setConfirmText] = useState('');
  const [restoring, setRestoring] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const fileRef = useRef(null);

  const load = useCallback(async () => {
    try {
      setData(await getBackups());
    } catch (e) {
      notify(e.response?.data?.message || 'Could not load backups', 'error');
    }
  }, [notify]);
  useEffect(() => { load(); }, [load]);

  const backUpNow = async () => {
    setBusy(true);
    try {
      const b = await createBackup();
      notify(`Backup ready: ${b.rowCount} records`);
      await load();
    } catch (e) {
      notify(e.response?.data?.message || 'Backup failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  const saveSchedule = async (patch) => {
    const next = { ...data, ...patch };
    setData(next);
    try {
      await updateSettings({
        'backup.autoBackup': String(next.autoBackup), 'backup.frequency': next.frequency, 'backup.retentionDays': String(next.retentionDays),
      });
      notify('Backup schedule saved');
      load();
    } catch (e) {
      notify(e.response?.data?.message || 'Could not save', 'error');
      load();
    }
  };

  const check = async (id) => {
    setChecks((c) => ({ ...c, [id]: 'busy' }));
    try {
      const v = await verifyBackup(id);
      setChecks((c) => ({ ...c, [id]: v }));
    } catch (e) {
      setChecks((c) => ({ ...c, [id]: { ok: false, message: e.response?.data?.message || 'Check failed' } }));
    }
  };

  const doRestore = async () => {
    setRestoring(true);
    try {
      const r = await restoreBackup(restoreTarget.id);
      notify(`Restored ${r.rows} records. A safety copy of the previous data was kept.`);
      setRestoreTarget(null);
      setTimeout(() => window.location.reload(), 1200);
    } catch (e) {
      notify(e.response?.data?.message || 'Restore failed', 'error');
    } finally {
      setRestoring(false);
    }
  };

  const onUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    try {
      await uploadBackup(file);
      notify('Backup file uploaded — you can now restore it from the list');
      await load();
    } catch (err) {
      notify(err.response?.data?.message || 'Upload failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  if (!data) return <Skeleton variant="rounded" height={420} sx={{ borderRadius: 3 }} />;

  const list = data.backups || [];
  const protectedNow = list.length > 0 && (Date.now() - new Date(data.lastBackupAt).getTime()) < 8 * 86400000;
  const top = Object.entries(data.liveTables || {}).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  const maxRows = top.length ? top[0][1] : 1;
  const heroColor = protectedNow ? '#2E7D5B' : list.length ? '#B9772B' : '#B5493F';

  return (
    <Box>
      <input ref={fileRef} type="file" accept=".zip,application/zip" hidden onChange={onUpload} />

      {/* ---- hero ---- */}
      <Box sx={{ position: 'relative', overflow: 'hidden', p: { xs: 2.5, md: 3 }, borderRadius: 3, color: '#fff', animation: `${rise} .45s ease both`,
        background: `linear-gradient(135deg, ${heroColor}, #16223d 85%)` }}>
        <Box sx={{ position: 'absolute', right: -60, top: -60, width: 260, height: 260, borderRadius: '50%', border: '30px solid rgba(255,255,255,.06)' }} />
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap', position: 'relative' }}>
          <Box sx={{ width: 56, height: 56, borderRadius: 3, display: 'grid', placeItems: 'center', bgcolor: 'rgba(255,255,255,.14)' }}>
            {busy ? <Box sx={{ display: 'grid', animation: `${spin} 1.2s linear infinite` }}><DatabaseBackup size={28} /></Box>
              : protectedNow ? <ShieldCheck size={28} /> : <ShieldAlert size={28} />}
          </Box>
          <Box sx={{ flex: 1, minWidth: 220 }}>
            <Typography sx={{ fontSize: '1.25rem', fontWeight: 800 }}>
              {busy ? 'Backing up your data…' : protectedNow ? 'Your data is backed up' : list.length ? 'Your last backup is getting old' : 'No backups yet'}
            </Typography>
            <Typography sx={{ fontSize: '0.8125rem', opacity: 0.85 }}>
              {data.autoBackup
                ? `Automatic backups are on — next one ${until(data.nextAutoAt)}.`
                : 'Automatic backups are off. Turn them on below so you never have to remember.'}
            </Typography>
          </Box>
          <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
            <Button variant="outlined" startIcon={<CloudUpload size={16} />} disabled={busy} onClick={() => fileRef.current?.click()}
              sx={{ color: '#fff', borderColor: 'rgba(255,255,255,.4)', '&:hover': { borderColor: '#fff', bgcolor: 'rgba(255,255,255,.08)' } }}>
              Restore from a file
            </Button>
            <Button variant="contained" startIcon={busy ? <CircularProgress size={15} color="inherit" /> : <DatabaseBackup size={16} />} disabled={busy} onClick={backUpNow}
              sx={{ bgcolor: '#fff', color: '#16223d', fontWeight: 800, '&:hover': { bgcolor: '#eef2f8' } }}>
              {busy ? 'Working…' : 'Back up now'}
            </Button>
          </Box>
        </Box>
        {busy && (
          <Box sx={{ mt: 2, height: 4, borderRadius: 9, bgcolor: 'rgba(255,255,255,.15)', overflow: 'hidden' }}>
            <Box sx={{ width: '40%', height: '100%', bgcolor: '#fff', borderRadius: 9, animation: `${sweep} 1.1s ease-in-out infinite` }} />
          </Box>
        )}
        <Box sx={{ display: 'flex', gap: 1.25, flexWrap: 'wrap', mt: 2.5, position: 'relative' }}>
          <Stat icon={Clock} label="LAST BACKUP" value={ago(data.lastBackupAt)} hint={data.lastBackupAt ? formatDateTime(data.lastBackupAt) : 'Take your first one now'} />
          <Stat icon={CalendarClock} label="NEXT AUTOMATIC" value={data.autoBackup ? until(data.nextAutoAt) : 'Off'} hint={data.autoBackup ? FREQUENCIES.find((f) => f[0] === data.frequency)?.[1] : 'Schedule below'} />
          <Stat icon={HardDrive} label="STORED" value={`${list.length} backup${list.length === 1 ? '' : 's'}`} hint={bytes(data.totalBytes || 0)} />
          <Stat icon={Layers} label="COVERS" value={`${(data.liveRows || 0).toLocaleString()} records`} hint={`${top.length} kinds of data`} />
        </Box>
      </Box>

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0,1fr)', lg: 'minmax(0,1fr) minmax(0,1fr)' }, gap: 2, mt: 2 }}>
        {/* ---- schedule ---- */}
        <Box sx={{ p: 2.25, borderRadius: 3, border: `1px solid ${colors.border}`, bgcolor: colors.paper, animation: `${rise} .45s ease both`, animationDelay: '.05s' }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25, mb: 2 }}>
            <Box sx={{ width: 38, height: 38, borderRadius: 2, display: 'grid', placeItems: 'center', bgcolor: fade('#3C8C6A', 0.12), color: '#3C8C6A' }}><Bot size={19} /></Box>
            <Box sx={{ flex: 1 }}>
              <Typography sx={{ fontWeight: 750 }}>Automatic backups</Typography>
              <Typography sx={{ fontSize: '0.75rem', color: colors.textMuted }}>Taken in the background on the server, no one needs to be signed in</Typography>
            </Box>
            <Switch checked={!!data.autoBackup} onChange={(e) => saveSchedule({ autoBackup: e.target.checked })} />
          </Box>
          <Box sx={{ opacity: data.autoBackup ? 1 : 0.5, transition: 'opacity .3s', pointerEvents: data.autoBackup ? 'auto' : 'none' }}>
            <Typography sx={{ fontSize: '0.75rem', fontWeight: 700, color: colors.textMuted, mb: 0.75 }}>HOW OFTEN</Typography>
            <Box sx={{ display: 'flex', gap: 0.75, flexWrap: 'wrap', mb: 2 }}>
              {FREQUENCIES.map(([v, l]) => {
                const on = data.frequency === v;
                return <Chip key={v} label={l} onClick={() => saveSchedule({ frequency: v })}
                  sx={{ fontWeight: 700, bgcolor: on ? '#3C8C6A' : fade('#3C8C6A', 0.08), color: on ? '#fff' : '#3C8C6A', '&:hover': { bgcolor: on ? '#3C8C6A' : fade('#3C8C6A', 0.16) } }} />;
              })}
            </Box>
            <Typography sx={{ fontSize: '0.75rem', fontWeight: 700, color: colors.textMuted, mb: 0.75 }}>KEEP AUTOMATIC BACKUPS FOR</Typography>
            <Box sx={{ display: 'flex', gap: 0.75, flexWrap: 'wrap' }}>
              {RETENTION.map((d) => {
                const on = String(data.retentionDays) === String(d);
                return <Chip key={d} label={d === 365 ? '1 year' : `${d} days`} onClick={() => saveSchedule({ retentionDays: d })}
                  sx={{ fontWeight: 700, bgcolor: on ? '#2F6DB5' : fade('#2F6DB5', 0.08), color: on ? '#fff' : '#2F6DB5', '&:hover': { bgcolor: on ? '#2F6DB5' : fade('#2F6DB5', 0.16) } }} />;
              })}
            </Box>
            <Typography sx={{ fontSize: '0.72rem', color: colors.textMuted, mt: 1.5 }}>
              Backups you take yourself are kept until you delete them.
            </Typography>
          </Box>
        </Box>

        {/* ---- what's inside ---- */}
        <Box sx={{ p: 2.25, borderRadius: 3, border: `1px solid ${colors.border}`, bgcolor: colors.paper, animation: `${rise} .45s ease both`, animationDelay: '.1s' }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25, mb: 1.5 }}>
            <Box sx={{ width: 38, height: 38, borderRadius: 2, display: 'grid', placeItems: 'center', bgcolor: fade('#7E6CC4', 0.12), color: '#7E6CC4' }}><Layers size={19} /></Box>
            <Box sx={{ flex: 1 }}>
              <Typography sx={{ fontWeight: 750 }}>What a backup contains</Typography>
              <Typography sx={{ fontSize: '0.75rem', color: colors.textMuted }}>{(data.liveRows || 0).toLocaleString()} records today</Typography>
            </Box>
          </Box>
          <Box sx={{ display: 'grid', gap: 0.75, maxHeight: 190, overflowY: 'auto', pr: 0.5 }}>
            {top.slice(0, 12).map(([t, n], i) => (
              <Box key={t} sx={{ display: 'grid', gridTemplateColumns: '130px 1fr 52px', alignItems: 'center', gap: 1 }}>
                <Typography noWrap sx={{ fontSize: '0.75rem' }} title={tableLabel(t)}>{tableLabel(t)}</Typography>
                <Box sx={{ height: 8, borderRadius: 9, bgcolor: fade(BAR_COLORS[i % BAR_COLORS.length], 0.12) }}>
                  <Box sx={{ height: '100%', width: `${Math.max(3, (n / maxRows) * 100)}%`, borderRadius: 9, bgcolor: BAR_COLORS[i % BAR_COLORS.length],
                    animation: `${rise} .6s ease both`, animationDelay: `${0.1 + i * 0.04}s` }} />
                </Box>
                <Typography sx={{ fontSize: '0.75rem', fontWeight: 700, textAlign: 'right' }}>{n.toLocaleString()}</Typography>
              </Box>
            ))}
          </Box>
          <Typography sx={{ fontSize: '0.72rem', color: colors.textMuted, mt: 1.25 }}>
            Sign-in accounts and passwords are never put in a backup file. Restoring keeps your users, roles, security policy and audit log as they are.
          </Typography>
        </Box>
      </Box>

      {/* ---- timeline ---- */}
      <Box sx={{ mt: 2, p: 2.25, borderRadius: 3, border: `1px solid ${colors.border}`, bgcolor: colors.paper, animation: `${rise} .45s ease both`, animationDelay: '.15s' }}>
        <Typography sx={{ fontWeight: 750, mb: 1.5 }}>Backups</Typography>
        {list.length === 0 && (
          <Box sx={{ textAlign: 'center', py: 4, color: colors.textMuted }}>
            <Sparkles size={26} />
            <Typography sx={{ mt: 1, fontSize: '0.875rem' }}>No backups yet — “Back up now” takes one in a few seconds.</Typography>
          </Box>
        )}
        <Box sx={{ position: 'relative', pl: 3.5 }}>
          {list.length > 1 && <Box sx={{ position: 'absolute', left: 13, top: 18, bottom: 18, width: 2, bgcolor: colors.border }} />}
          {list.map((b, i) => {
            const k = KIND[b.kind] || KIND.MANUAL;
            const KIcon = k.icon;
            const c = checks[b.id];
            return (
              <Box key={b.id} sx={{ position: 'relative', mb: 1.25, animation: `${rise} .4s ease both`, animationDelay: `${0.15 + Math.min(i, 8) * 0.04}s` }}>
                <Box sx={{ position: 'absolute', left: -28, top: 14, width: 26, height: 26, borderRadius: '50%', display: 'grid', placeItems: 'center',
                  bgcolor: k.color, color: '#fff', boxShadow: `0 0 0 4px ${colors.paper}` }}><KIcon size={13} /></Box>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap', p: 1.5, borderRadius: 2.5, border: `1px solid ${colors.border}`,
                  transition: 'border-color .2s, box-shadow .2s', '&:hover': { borderColor: fade(k.color, 0.5), boxShadow: `0 6px 18px -10px ${fade(k.color, 0.6)}` } }}>
                  <Box sx={{ flex: 1, minWidth: 220 }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                      <Typography sx={{ fontWeight: 700, fontSize: '0.875rem' }}>{formatDateTime(b.createdAt)}</Typography>
                      <Chip size="small" label={k.label} sx={{ height: 20, fontSize: '0.68rem', fontWeight: 700, bgcolor: fade(k.color, 0.12), color: k.color }} />
                      {b.restoredAt && <Chip size="small" icon={<RotateCcw size={11} />} label={`Restored ${ago(b.restoredAt)}`}
                        sx={{ height: 20, fontSize: '0.68rem', fontWeight: 700, bgcolor: fade(colors.warning, 0.12), color: colors.warning, '& .MuiChip-icon': { color: 'inherit' } }} />}
                    </Box>
                    <Typography sx={{ fontSize: '0.75rem', color: colors.textMuted, mt: 0.25 }}>
                      {b.rowCount.toLocaleString()} records · {b.tableCount} tables · {bytes(b.sizeBytes)}{b.createdBy && b.createdBy !== 'system' ? ` · by ${b.createdBy}` : ''}{b.note ? ` · ${b.note}` : ''}
                    </Typography>
                    {c && c !== 'busy' && (
                      <Typography sx={{ fontSize: '0.75rem', mt: 0.5, display: 'flex', alignItems: 'center', gap: 0.5, color: c.ok ? colors.success : colors.danger, fontWeight: 600 }}>
                        {c.ok ? <CheckCircle2 size={13} /> : <AlertTriangle size={13} />} {c.message}
                      </Typography>
                    )}
                  </Box>
                  <Box sx={{ display: 'flex', gap: 0.5, alignItems: 'center' }}>
                    <Tooltip title="Check the file is complete">
                      <span><IconButton size="small" onClick={() => check(b.id)} disabled={c === 'busy'}>
                        {c === 'busy' ? <CircularProgress size={16} /> : <ShieldCheck size={17} />}
                      </IconButton></span>
                    </Tooltip>
                    <Tooltip title="Download a copy">
                      <IconButton size="small" onClick={() => downloadBackup(b.id, b.fileName).catch(() => notify('Download failed', 'error'))}><Download size={17} /></IconButton>
                    </Tooltip>
                    <Tooltip title="Delete">
                      <IconButton size="small" onClick={() => setDeleteTarget(b)} sx={{ color: colors.danger }}><Trash2 size={17} /></IconButton>
                    </Tooltip>
                    <Button size="small" variant="outlined" startIcon={<RotateCcw size={14} />} onClick={() => { setConfirmText(''); setRestoreTarget(b); }}>Restore</Button>
                  </Box>
                </Box>
              </Box>
            );
          })}
        </Box>
      </Box>

      {/* ---- restore dialog ---- */}
      <Dialog open={!!restoreTarget} onClose={() => !restoring && setRestoreTarget(null)} maxWidth="xs" fullWidth>
        <DialogContent sx={{ pt: 3 }}>
          <Box sx={{ width: 52, height: 52, borderRadius: 3, display: 'grid', placeItems: 'center', bgcolor: fade(colors.warning, 0.14), color: colors.warning, mb: 1.5 }}>
            <RotateCcw size={26} />
          </Box>
          <Typography sx={{ fontWeight: 800, fontSize: '1.125rem' }}>Restore this backup?</Typography>
          {restoreTarget && (
            <Typography sx={{ fontSize: '0.875rem', color: colors.textSecondary, mt: 0.75 }}>
              Your items, stock, purchases, projects and settings go back to how they were on <b>{formatDateTime(restoreTarget.createdAt)}</b>.
              Anything changed since then is replaced.
            </Typography>
          )}
          <Alert severity="info" icon={<LifeBuoy size={18} />} sx={{ mt: 1.5, fontSize: '0.8125rem' }}>
            A safety copy of today’s data is taken first, so you can undo this.
          </Alert>
          <TextField fullWidth size="small" sx={{ mt: 2 }} label="Type RESTORE to confirm" value={confirmText} onChange={(e) => setConfirmText(e.target.value)} autoFocus />
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5 }}>
          <Button onClick={() => setRestoreTarget(null)} disabled={restoring}>Cancel</Button>
          <Button variant="contained" color="warning" disabled={confirmText !== 'RESTORE' || restoring} onClick={doRestore}
            startIcon={restoring ? <CircularProgress size={15} color="inherit" /> : <RotateCcw size={16} />}>
            {restoring ? 'Restoring…' : 'Restore'}
          </Button>
        </DialogActions>
      </Dialog>

      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete this backup?"
        message={deleteTarget ? `The backup from ${formatDateTime(deleteTarget.createdAt)} will be removed for good.` : ''}
        confirmText="Delete"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          try {
            await deleteBackup(deleteTarget.id);
            notify('Backup deleted');
            load();
          } catch (e) {
            notify(e.response?.data?.message || 'Could not delete', 'error');
          } finally {
            setDeleteTarget(null);
          }
        }}
      />
    </Box>
  );
};

export default BackupCenter;
