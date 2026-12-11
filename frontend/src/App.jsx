import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import Layout from './components/Layout';
import ProtectedRoute from './components/ProtectedRoute';
import { AuthProvider } from './context/AuthContext';
import AuditLogPage from './pages/AuditLogPage';
import BusinessSettingsPage from './pages/BusinessSettingsPage';
import CategoriesPage from './pages/CategoriesPage';
import CreditNotesPage from './pages/CreditNotesPage';
import CustomersPage from './pages/CustomersPage';
import DashboardPage from './pages/DashboardPage';
import InvoiceDetailPage from './pages/InvoiceDetailPage';
import InvoicesPage from './pages/InvoicesPage';
import InventoryPage from './pages/InventoryPage';
import LoginPage from './pages/LoginPage';
import NewInvoicePage from './pages/NewInvoicePage';
import NewPurchasePage from './pages/NewPurchasePage';
import PaymentsPage from './pages/PaymentsPage';
import ProductsPage from './pages/ProductsPage';
import PurchaseDetailPage from './pages/PurchaseDetailPage';
import PurchasesPage from './pages/PurchasesPage';
import ReportsPage from './pages/ReportsPage';
import StaffDetailPage from './pages/StaffDetailPage';
import StaffPage from './pages/StaffPage';
import StaffSalesPage from './pages/StaffSalesPage';
import SuppliersPage from './pages/SuppliersPage';
import './App.css';
import LandingPage from './pages/LandingPage';

function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/login" element={<LoginPage />} />

          <Route
            element={
              <ProtectedRoute>
                <Layout />
              </ProtectedRoute>
            }
          >
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/customers" element={<CustomersPage />} />
            <Route path="/categories" element={<CategoriesPage />} />
            <Route path="/products" element={<ProductsPage />} />
            <Route path="/inventory" element={<InventoryPage />} />
            <Route path="/invoices" element={<InvoicesPage />} />
            <Route path="/invoices/new" element={<NewInvoicePage />} />
            <Route path="/invoices/:id" element={<InvoiceDetailPage />} />
            <Route path="/payments" element={<PaymentsPage />} />
            <Route path="/credit-notes" element={<CreditNotesPage />} />
            <Route path="/suppliers" element={<SuppliersPage />} />
            <Route path="/purchases" element={<PurchasesPage />} />
            <Route path="/purchases/new" element={<NewPurchasePage />} />
            <Route path="/purchases/:id" element={<PurchaseDetailPage />} />
            <Route
              path="/reports"
              element={
                <ProtectedRoute allowedRoles={['admin']}>
                  <ReportsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/audit-logs"
              element={
                <ProtectedRoute allowedRoles={['admin']}>
                  <AuditLogPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/business-settings"
              element={
                <ProtectedRoute allowedRoles={['admin']}>
                  <BusinessSettingsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/staff"
              element={
                <ProtectedRoute allowedRoles={['admin']}>
                  <StaffPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/staff/:id"
              element={
                <ProtectedRoute allowedRoles={['admin']}>
                  <StaffDetailPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/staff-sales"
              element={
                <ProtectedRoute allowedRoles={['admin']}>
                  <StaffSalesPage />
                </ProtectedRoute>
              }
            />
          </Route>

          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
