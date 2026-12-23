import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import ProtectedRoute from '../auth/ProtectedRoute';
import RoleRoute from '../auth/RoleRoute';
import { P, SETTINGS_ACCESS } from '../auth/permissions';
import Layout from '../components/layout/Layout';
import ScrollToTop from '../components/common/ScrollToTop';
import RouteProgress from '../components/common/RouteProgress';
import LoginPage from '../pages/LoginPage';
import { prefetchRackLayout } from '../api/storageRackApi';

// Lazy-load page bundles so each route is code-split and loaded on demand.
const DashboardPage = lazy(() => import('../pages/DashboardPage'));
const EquipmentPage = lazy(() => import('../pages/EquipmentPage'));
const ComponentsPage = lazy(() => import('../pages/ComponentsPage'));
const ComponentCategoriesPage = lazy(() => import('../pages/ComponentCategoriesPage'));
const InventoryPage = lazy(() => import('../pages/InventoryPage'));
const ProjectsPage = lazy(() => import('../pages/ProjectsPage'));
const ProjectWorkspacePage = lazy(() => import('../pages/ProjectWorkspacePage'));
const UsedComponentsPage = lazy(() => import('../pages/UsedComponentsPage'));
const PurchasesPage = lazy(() => import('../pages/PurchasesPage'));
const SuppliersPage = lazy(() => import('../pages/SuppliersPage'));
const SupplierProfilePage = lazy(() => import('../pages/SupplierProfilePage'));
const ReportsPage = lazy(() => import('../pages/ReportsPage'));
const InventoryReportPage = lazy(() => import('../pages/InventoryReportPage'));
const SettingsPage = lazy(() => import('../pages/SettingsPage'));
const BillingPage = lazy(() => import('../pages/BillingPage'));
const NotificationsPage = lazy(() => import('../pages/NotificationsPage'));
// The 3D page's data request starts together with its (large, three.js) code download.
const Storage3DPage = lazy(() => { prefetchRackLayout(); return import('../pages/Storage3DPage'); });
const SignupPage = lazy(() => import('../pages/SignupPage'));
const ForgotPasswordPage = lazy(() => import('../pages/ForgotPasswordPage'));
const ResetPasswordPage = lazy(() => import('../pages/ResetPasswordPage'));
const SecurityPage = lazy(() => import('../pages/SecurityPage'));
const StockLedgerPage = lazy(() => import('../pages/StockLedgerPage'));
const AuditLogPage = lazy(() => import('../pages/AuditLogPage'));
const LocationsPage = lazy(() => import('../pages/LocationsPage'));
const PurchaseOrdersPage = lazy(() => import('../pages/PurchaseOrdersPage'));
const StockCountsPage = lazy(() => import('../pages/StockCountsPage'));
const StockCountPage = lazy(() => import('../pages/StockCountPage'));
const ReturnsPage = lazy(() => import('../pages/ReturnsPage'));
const ImportExportPage = lazy(() => import('../pages/ImportExportPage'));
const ItemPage = lazy(() => import('../pages/ItemPage'));
const WelcomePage = lazy(() => import('../pages/WelcomePage'));
const ReorderPlannerPage = lazy(() => import('../pages/ReorderPlannerPage'));
const BatchesPage = lazy(() => import('../pages/BatchesPage'));
const ReservationsPage = lazy(() => import('../pages/ReservationsPage'));
const KitsPage = lazy(() => import('../pages/KitsPage'));
const ValuationPage = lazy(() => import('../pages/ValuationPage'));
const SalesOrdersPage = lazy(() => import('../pages/SalesOrdersPage'));
const InvoicesPage = lazy(() => import('../pages/InvoicesPage'));
const ApprovalsPage = lazy(() => import('../pages/ApprovalsPage'));
const FaultsPage = lazy(() => import('../pages/FaultsPage'));

// Module selection (post-login landing).
const ModuleSelectionPage = lazy(() => import('../pages/ModuleSelectionPage'));

// Public phone-capture page (opened by scanning the desktop QR — no login).
const MobileCapturePage = lazy(() => import('../pages/MobileCapturePage'));

// Book Management module — its own layout + pages, fully separate from Inventory.
const LibraryLayout = lazy(() => import('../components/library/LibraryLayout'));
const LibraryDashboardPage = lazy(() => import('../pages/library/LibraryDashboardPage'));
const BooksPage = lazy(() => import('../pages/library/BooksPage'));
const IssueBookPage = lazy(() => import('../pages/library/IssueBookPage'));
const ReturnBookPage = lazy(() => import('../pages/library/ReturnBookPage'));
const IssuedBooksPage = lazy(() => import('../pages/library/IssuedBooksPage'));
const BookHistoryPage = lazy(() => import('../pages/library/BookHistoryPage'));
const MembersPage = lazy(() => import('../pages/library/MembersPage'));
const LibraryReportsPage = lazy(() => import('../pages/library/LibraryReportsPage'));
const LibrarySettingsPage = lazy(() => import('../pages/library/LibrarySettingsPage'));

// Thin top progress bar while a lazy page chunk downloads (spinner only if it is slow).
const PageFallback = RouteProgress;

const AppRoutes = () => {
  const { isAuthenticated } = useAuth();

  return (
    <>
      <ScrollToTop />
      <Routes>
      <Route
        path="/login"
        element={isAuthenticated ? <Navigate to="/modules" replace /> : <LoginPage />}
      />

      {/* Public: self-service company sign-up (creates a new company + owner account). */}
      <Route
        path="/signup"
        element={
          isAuthenticated
            ? <Navigate to="/modules" replace />
            : <Suspense fallback={<PageFallback />}><SignupPage /></Suspense>
        }
      />

      {/* Public: forgotten password, and the one-time reset link (works signed in or out). */}
      <Route
        path="/forgot-password"
        element={
          isAuthenticated
            ? <Navigate to="/account/security" replace />
            : <Suspense fallback={<PageFallback />}><ForgotPasswordPage /></Suspense>
        }
      />
      <Route
        path="/reset-password"
        element={<Suspense fallback={<PageFallback />}><ResetPasswordPage /></Suspense>}
      />

      {/* Public: phone invoice capture (reached by scanning the desktop QR). No auth. */}
      <Route
        path="/m/capture"
        element={<Suspense fallback={<PageFallback />}><MobileCapturePage /></Suspense>}
      />

      {/* First-time company setup wizard (F2) — standalone, full screen */}
      <Route
        path="/welcome"
        element={
          <ProtectedRoute>
            <Suspense fallback={<PageFallback />}><WelcomePage /></Suspense>
          </ProtectedRoute>
        }
      />

      {/* Post-login module selection — standalone, outside any module layout */}
      <Route
        path="/modules"
        element={
          <ProtectedRoute>
            <Suspense fallback={<PageFallback />}><ModuleSelectionPage /></Suspense>
          </ProtectedRoute>
        }
      />

      {/* ===== Inventory Management (existing — unchanged) ===== */}
      <Route
        element={
          <ProtectedRoute>
            <Layout />
          </ProtectedRoute>
        }
      >
        <Route index element={<Navigate to="/modules" replace />} />
        {/* Everyone's own password, two-step sign-in, devices and sign-in history. */}
        <Route
          path="account/security"
          element={<Suspense fallback={<PageFallback />}><SecurityPage /></Suspense>}
        />
        <Route
          path="dashboard"
          element={<Suspense fallback={<PageFallback />}><DashboardPage /></Suspense>}
        />
        <Route
          path="equipment"
          element={<RoleRoute perm={P.EQUIPMENT_VIEW}><Suspense fallback={<PageFallback />}><EquipmentPage /></Suspense></RoleRoute>}
        />
        <Route
          path="components"
          element={<RoleRoute perm={P.COMPONENTS_VIEW}><Suspense fallback={<PageFallback />}><ComponentsPage /></Suspense></RoleRoute>}
        />
        {/* Readable by USER for the same reason the components list is: the category
            endpoints are open to any signed-in user, and only the create/edit/delete
            controls inside are gated on write access. */}
        <Route
          path="component-categories"
          element={<RoleRoute perm={P.COMPONENTS_VIEW}><Suspense fallback={<PageFallback />}><ComponentCategoriesPage /></Suspense></RoleRoute>}
        />
        {/* 3D racks — readable by every signed-in user, like the components list. */}
        <Route
          path="storage-3d"
          element={<RoleRoute perm={P.STORAGE_VIEW}><Suspense fallback={<PageFallback />}><Storage3DPage /></Suspense></RoleRoute>}
        />
        <Route
          path="projects"
          element={<RoleRoute perm={P.PROJECTS_VIEW}><Suspense fallback={<PageFallback />}><ProjectsPage /></Suspense></RoleRoute>}
        />
        <Route
          path="projects/used"
          element={<RoleRoute perm={P.PROJECTS_VIEW}><Suspense fallback={<PageFallback />}><UsedComponentsPage /></Suspense></RoleRoute>}
        />
        <Route
          path="projects/:projectId"
          element={<RoleRoute perm={P.PROJECTS_VIEW}><Suspense fallback={<PageFallback />}><ProjectWorkspacePage /></Suspense></RoleRoute>}
        />
        <Route
          path="inventory"
          element={<RoleRoute perm={P.STOCK_ADJUST}><Suspense fallback={<PageFallback />}><InventoryPage /></Suspense></RoleRoute>}
        />
        {/* Stock ledger: every movement with running balance; adjusting needs STOCK_ADJUST (checked inside). */}
        <Route
          path="stock-ledger"
          element={<RoleRoute perm={P.COMPONENTS_VIEW}><Suspense fallback={<PageFallback />}><StockLedgerPage /></Suspense></RoleRoute>}
        />
        <Route
          path="locations"
          element={<RoleRoute perm={P.COMPONENTS_VIEW}><Suspense fallback={<PageFallback />}><LocationsPage /></Suspense></RoleRoute>}
        />
        <Route
          path="stock-counts"
          element={<RoleRoute perm={P.COMPONENTS_VIEW}><Suspense fallback={<PageFallback />}><StockCountsPage /></Suspense></RoleRoute>}
        />
        <Route
          path="stock-counts/:id"
          element={<RoleRoute perm={P.COMPONENTS_VIEW}><Suspense fallback={<PageFallback />}><StockCountPage /></Suspense></RoleRoute>}
        />
        <Route
          path="returns"
          element={<RoleRoute perm={P.COMPONENTS_VIEW}><Suspense fallback={<PageFallback />}><ReturnsPage /></Suspense></RoleRoute>}
        />
        <Route
          path="components/:id"
          element={<RoleRoute perm={P.COMPONENTS_VIEW}><Suspense fallback={<PageFallback />}><ItemPage /></Suspense></RoleRoute>}
        />
        <Route
          path="import-export"
          element={<RoleRoute perm={P.COMPONENTS_VIEW}><Suspense fallback={<PageFallback />}><ImportExportPage /></Suspense></RoleRoute>}
        />
        <Route
          path="purchase-orders"
          element={<RoleRoute perm={P.PURCHASES_VIEW}><Suspense fallback={<PageFallback />}><PurchaseOrdersPage /></Suspense></RoleRoute>}
        />
        <Route
          path="batches"
          element={<RoleRoute perm={P.COMPONENTS_VIEW}><Suspense fallback={<PageFallback />}><BatchesPage /></Suspense></RoleRoute>}
        />
        <Route
          path="reservations"
          element={<RoleRoute perm={P.COMPONENTS_VIEW}><Suspense fallback={<PageFallback />}><ReservationsPage /></Suspense></RoleRoute>}
        />
        <Route
          path="kits"
          element={<RoleRoute perm={P.COMPONENTS_VIEW}><Suspense fallback={<PageFallback />}><KitsPage /></Suspense></RoleRoute>}
        />
        <Route
          path="valuation"
          element={<RoleRoute perm={P.REPORTS_VIEW}><Suspense fallback={<PageFallback />}><ValuationPage /></Suspense></RoleRoute>}
        />
        <Route
          path="sales-orders"
          element={<RoleRoute perm={P.SALES_VIEW}><Suspense fallback={<PageFallback />}><SalesOrdersPage /></Suspense></RoleRoute>}
        />
        <Route
          path="invoices"
          element={<RoleRoute perm={P.SALES_VIEW}><Suspense fallback={<PageFallback />}><InvoicesPage /></Suspense></RoleRoute>}
        />
        <Route
          path="approvals"
          element={<Suspense fallback={<PageFallback />}><ApprovalsPage /></Suspense>}
        />
        <Route
          path="reorder"
          element={<RoleRoute perm={P.COMPONENTS_VIEW}><Suspense fallback={<PageFallback />}><ReorderPlannerPage /></Suspense></RoleRoute>}
        />
        <Route
          path="faults"
          element={<RoleRoute perm={[P.COMPONENTS_VIEW, P.EQUIPMENT_VIEW, P.REPORTS_VIEW]}><Suspense fallback={<PageFallback />}><FaultsPage /></Suspense></RoleRoute>}
        />
        <Route
          path="audit-log"
          element={<RoleRoute perm={P.AUDIT_VIEW}><Suspense fallback={<PageFallback />}><AuditLogPage /></Suspense></RoleRoute>}
        />
        <Route
          path="purchases"
          element={<RoleRoute perm={P.PURCHASES_VIEW}><Suspense fallback={<PageFallback />}><PurchasesPage /></Suspense></RoleRoute>}
        />
        <Route
          path="suppliers"
          element={<RoleRoute perm={P.SUPPLIERS_VIEW}><Suspense fallback={<PageFallback />}><SuppliersPage /></Suspense></RoleRoute>}
        />
        <Route
          path="suppliers/:id"
          element={<RoleRoute perm={P.SUPPLIERS_VIEW}><Suspense fallback={<PageFallback />}><SupplierProfilePage /></Suspense></RoleRoute>}
        />
        <Route
          path="reports"
          element={<RoleRoute perm={P.REPORTS_VIEW}><Suspense fallback={<PageFallback />}><ReportsPage /></Suspense></RoleRoute>}
        />
        <Route
          path="reports/inventory"
          element={<RoleRoute perm={P.REPORTS_VIEW}><Suspense fallback={<PageFallback />}><InventoryReportPage /></Suspense></RoleRoute>}
        />
        <Route
          path="notifications"
          element={<Suspense fallback={<PageFallback />}><NotificationsPage /></Suspense>}
        />
        <Route
          path="settings"
          element={<RoleRoute perm={SETTINGS_ACCESS}><Suspense fallback={<PageFallback />}><SettingsPage /></Suspense></RoleRoute>}
        />
        <Route
          path="billing"
          element={<RoleRoute perm={SETTINGS_ACCESS}><Suspense fallback={<PageFallback />}><BillingPage /></Suspense></RoleRoute>}
        />
      </Route>

      {/* ===== Book Management (separate layout) =====
          Every /api/v1/library endpoint is ADMIN-only server-side, so the whole
          module is gated here too — otherwise a USER would land on a full UI in
          which every request comes back 403. */}
      <Route
        path="/library"
        element={
          <ProtectedRoute>
            <RoleRoute perm={P.LIBRARY_ACCESS} redirectTo="/modules">
              <Suspense fallback={<PageFallback />}><LibraryLayout /></Suspense>
            </RoleRoute>
          </ProtectedRoute>
        }
      >
        <Route index element={<Navigate to="/library/dashboard" replace />} />
        <Route path="dashboard" element={<Suspense fallback={<PageFallback />}><LibraryDashboardPage /></Suspense>} />
        <Route path="books" element={<Suspense fallback={<PageFallback />}><BooksPage /></Suspense>} />
        <Route path="issue" element={<Suspense fallback={<PageFallback />}><IssueBookPage /></Suspense>} />
        <Route path="return" element={<Suspense fallback={<PageFallback />}><ReturnBookPage /></Suspense>} />
        <Route path="issued" element={<Suspense fallback={<PageFallback />}><IssuedBooksPage /></Suspense>} />
        <Route path="history" element={<Suspense fallback={<PageFallback />}><BookHistoryPage /></Suspense>} />
        <Route path="members" element={<Suspense fallback={<PageFallback />}><MembersPage /></Suspense>} />
        <Route path="reports" element={<Suspense fallback={<PageFallback />}><LibraryReportsPage /></Suspense>} />
        <Route path="settings" element={<Suspense fallback={<PageFallback />}><LibrarySettingsPage /></Suspense>} />
      </Route>

        <Route path="*" element={<Navigate to={isAuthenticated ? '/modules' : '/login'} replace />} />
      </Routes>
    </>
  );
};

export default AppRoutes;
