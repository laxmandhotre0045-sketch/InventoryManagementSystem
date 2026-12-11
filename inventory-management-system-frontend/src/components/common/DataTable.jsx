import {
  Box, Card, Table, TableBody, TableCell, TableContainer,
  TableHead, TablePagination, TableRow, Skeleton, Typography, Divider, Button, Tooltip,
} from '@mui/material';
import { Download } from 'lucide-react';
import EmptyState from '../ui/EmptyState';
import SearchBar from '../ui/SearchBar';
import { downloadCsv } from '../../utils/csv';
import { colors } from '../../theme/tokens';

/**
 * Plain-text value of one cell for CSV export. Columns rendering rich JSX can give an
 * `exportValue(row)`; otherwise the raw field is used when it is a simple value.
 */
const exportCell = (col, row) => {
  if (col.exportValue) return col.exportValue(row);
  const v = row[col.field];
  if (v === null || v === undefined) return '';
  return typeof v === 'object' ? '' : v;
};

// Enterprise-grade data table.
// Backward-compatible: existing props (columns, rows, loading, page, rowsPerPage,
// totalElements, onPageChange, onRowsPerPageChange, emptyMessage, renderActions)
// still work. New optional props: title, search, onSearchChange, toolbarActions,
// emptyState, stickyHeader, exportFileName (adds an "Export CSV" button that saves
// the rows and columns currently shown; columns may set `exportValue(row)` and
// `exportable: false`).
const DataTable = ({
  columns,
  rows,
  rowKey = 'id',
  loading = false,
  page = 0,
  rowsPerPage = 10,
  totalElements = 0,
  onPageChange,
  onRowsPerPageChange,
  emptyMessage = 'No records found',
  renderActions,
  title,
  search,
  onSearchChange,
  searchPlaceholder = 'Search…',
  toolbarActions,
  emptyState,
  stickyHeader = true,
  minWidth = 720,
  exportFileName,
}) => {
  const colSpan = columns.length + (renderActions ? 1 : 0);
  const showToolbar = title || onSearchChange || toolbarActions || exportFileName;

  const handleExport = () => {
    const cols = columns.filter((c) => c.exportable !== false);
    const date = new Date().toISOString().slice(0, 10);
    const name = exportFileName.replace(/\.csv$/i, '');
    downloadCsv(`${name}-${date}.csv`, [
      cols.map((c) => c.headerName ?? c.field),
      ...rows.map((row) => cols.map((c) => exportCell(c, row))),
    ]);
  };

  return (
    <Card sx={{ width: '100%', overflow: 'hidden' }}>
      {showToolbar && (
        <>
          <Box
            sx={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 1.25,
              px: 2,
              py: 1.5,
            }}
          >
            {title ? (
              <Typography sx={{ fontSize: '0.875rem', fontWeight: 600 }}>{title}</Typography>
            ) : (
              <span />
            )}
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25, flexWrap: 'wrap' }}>
              {onSearchChange && (
                <SearchBar
                  value={search}
                  onChange={(e) => onSearchChange(e.target.value)}
                  placeholder={searchPlaceholder}
                  width={220}
                />
              )}
              {toolbarActions}
              {exportFileName && (
                <Tooltip title="Download the rows shown here as a CSV file">
                  <span>
                    <Button variant="outlined" size="small" startIcon={<Download size={15} />}
                      onClick={handleExport} disabled={loading || rows.length === 0}>
                      Export CSV
                    </Button>
                  </span>
                </Tooltip>
              )}
            </Box>
          </Box>
          <Divider />
        </>
      )}

      <TableContainer sx={{ maxHeight: stickyHeader ? 620 : 'none' }}>
        <Table stickyHeader={stickyHeader} sx={{ minWidth }}>
          <TableHead>
            <TableRow>
              {columns.map((col) => (
                <TableCell key={col.field} align={col.align || 'left'} sx={{ whiteSpace: 'nowrap' }}>
                  {col.headerName}
                </TableCell>
              ))}
              {renderActions && (
                <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                  Actions
                </TableCell>
              )}
            </TableRow>
          </TableHead>
          <TableBody>
            {loading ? (
              Array.from({ length: 6 }).map((_, i) => (
                <TableRow key={`sk-${i}`} hover={false}>
                  {Array.from({ length: colSpan }).map((__, j) => (
                    <TableCell key={j}>
                      <Skeleton variant="text" width={j === 0 ? '60%' : '80%'} height={16} />
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : rows.length === 0 ? (
              <TableRow hover={false}>
                <TableCell colSpan={colSpan} sx={{ borderBottom: 0, p: 0 }}>
                  {emptyState ? (
                    <EmptyState {...emptyState} />
                  ) : (
                    <Box sx={{ py: 5, textAlign: 'center' }}>
                      <Typography sx={{ fontSize: '0.8125rem' }} color="text.secondary">{emptyMessage}</Typography>
                    </Box>
                  )}
                </TableCell>
              </TableRow>
            ) : (
              rows.map((row, idx) => (
                <TableRow
                  key={row[rowKey] ?? idx}
                  hover
                  sx={{ '&:nth-of-type(even)': { bgcolor: colors.rowHover }, '&:hover': { bgcolor: colors.hover } }}
                >
                  {columns.map((col) => (
                    <TableCell key={col.field} align={col.align || 'left'}>
                      {col.render ? col.render(row) : (row[col.field] ?? <Box component="span" sx={{ color: colors.textMuted }}>—</Box>)}
                    </TableCell>
                  ))}
                  {renderActions && <TableCell align="right">{renderActions(row)}</TableCell>}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </TableContainer>

      {onPageChange && (
        <>
          <Divider />
          <TablePagination
            component="div"
            count={totalElements}
            page={page}
            onPageChange={(_, p) => onPageChange(p)}
            rowsPerPage={rowsPerPage}
            onRowsPerPageChange={(e) => onRowsPerPageChange(parseInt(e.target.value, 10))}
            rowsPerPageOptions={[5, 10, 25, 50]}
            sx={{ '& .MuiTablePagination-toolbar': { px: 2 } }}
          />
        </>
      )}
    </Card>
  );
};

export default DataTable;
