import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { AppLayout } from '@/components/AppLayout';
import { Skeleton } from '@/components/ui';

const Login = lazy(() => import('@/pages/Login'));
const Dashboard = lazy(() => import('@/pages/Dashboard'));
const Orders = lazy(() => import('@/pages/Orders'));
const OrderDetail = lazy(() => import('@/pages/OrderDetail'));
const Products = lazy(() => import('@/pages/Products'));
const Customers = lazy(() => import('@/pages/Customers'));
const Suppliers = lazy(() => import('@/pages/Suppliers'));
const Transactions = lazy(() => import('@/pages/Transactions'));
const Shipments = lazy(() => import('@/pages/Shipments'));
const Anomalies = lazy(() => import('@/pages/Anomalies'));
const AnomalyDetail = lazy(() => import('@/pages/AnomalyDetail'));
const Reports = lazy(() => import('@/pages/Reports'));
const Users = lazy(() => import('@/pages/Users'));
const Settings = lazy(() => import('@/pages/Settings'));
const Health = lazy(() => import('@/pages/Health'));

function Guard({ admin }: { admin?: boolean }) {
  const { loading, session, profile, isAdmin, recovering } = useAuth();
  if (loading) return <div className="p-6"><Skeleton className="h-8 w-48" /></div>;
  if (!session || recovering || !profile?.is_active) return <Navigate to="/login" replace />;
  if (admin && !isAdmin) return <Navigate to="/" replace />;
  return <AppLayout />;
}

export default function App() {
  return (
    <Suspense fallback={<div className="p-6"><Skeleton className="h-8 w-48" /></div>}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route element={<Guard />}>
          <Route index element={<Dashboard />} />
          <Route path="orders" element={<Orders />} />
          <Route path="orders/:id" element={<OrderDetail />} />
          <Route path="products" element={<Products />} />
          <Route path="customers" element={<Customers />} />
          <Route path="suppliers" element={<Suppliers />} />
          <Route path="transactions" element={<Transactions />} />
          <Route path="shipments" element={<Shipments />} />
          <Route path="anomalies" element={<Anomalies />} />
          <Route path="anomalies/:id" element={<AnomalyDetail />} />
          <Route path="reports" element={<Reports />} />
        </Route>
        <Route element={<Guard admin />}>
          <Route path="users" element={<Users />} />
          <Route path="settings" element={<Settings />} />
          <Route path="health" element={<Health />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}
