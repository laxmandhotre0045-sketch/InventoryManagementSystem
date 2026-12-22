import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Alert, Box, Button, Snackbar } from '@mui/material';
import { ArrowLeft, FileSpreadsheet, PackageMinus } from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { P } from '../auth/permissions';
import UsedComponentsPanel from '../components/projects/UsedComponentsPanel';
import UseComponentDialog from '../components/projects/UseComponentDialog';
import BomUsageDialog from '../components/projects/BomUsageDialog';
import { PageHeader } from '../components/ui';

/** Projects → Used components: every part used, broken or taken out for another reason, in any project or none. */
const UsedComponentsPage = () => {
  const navigate = useNavigate();
  const { can } = useAuth();
  // Recording takes parts out of stock: same right the server asks for.
  const writeAccess = can(P.PROJECTS_EDIT);
  const [open, setOpen] = useState(false);
  const [bomOpen, setBomOpen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [snack, setSnack] = useState({ open: false, message: '', severity: 'success' });

  return (
    <Box>
      <PageHeader
        title="Used components"
        subtitle="Components used, broken or taken out for another reason — in every project and from general stock."
        icon={PackageMinus}
        breadcrumbs={[{ label: 'Manage' }, { label: 'Projects', href: '/projects' }, { label: 'Used components' }]}
        actions={(
          <>
            <Button variant="text" startIcon={<ArrowLeft size={16} />} onClick={() => navigate('/projects')}>Projects</Button>
            {writeAccess && (
              <Button variant="outlined" startIcon={<FileSpreadsheet size={16} />} onClick={() => setBomOpen(true)}>
                From a BOM
              </Button>
            )}
            {writeAccess && (
              <Button variant="contained" startIcon={<PackageMinus size={16} />} onClick={() => setOpen(true)}>
                Record used component
              </Button>
            )}
          </>
        )}
      />

      <UsedComponentsPanel writeAccess={writeAccess} refreshKey={refreshKey} onRecord={() => setOpen(true)} />

      <UseComponentDialog
        open={open} onClose={() => setOpen(false)}
        onDone={(message) => { setOpen(false); setRefreshKey((k) => k + 1); setSnack({ open: true, message, severity: 'success' }); }}
      />

      <BomUsageDialog
        open={bomOpen} onClose={() => setBomOpen(false)}
        onDone={(message) => { setBomOpen(false); setRefreshKey((k) => k + 1); setSnack({ open: true, message, severity: 'success' }); }}
      />

      <Snackbar open={snack.open} autoHideDuration={4500} onClose={() => setSnack({ ...snack, open: false })}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}>
        <Alert severity={snack.severity} variant="filled" onClose={() => setSnack({ ...snack, open: false })}>{snack.message}</Alert>
      </Snackbar>
    </Box>
  );
};

export default UsedComponentsPage;
