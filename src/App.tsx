import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { AppLayout } from '@/components/AppLayout';
import { Skeleton } from '@/components/ui';

const Login = lazy(() => import('@/pages/Login'));
const Dashboard = lazy(() => import('@/pages/Dashboard'));
const Transactions = lazy(() => import('@/pages/Transactions'));
const RecordDetail = lazy(() => import('@/pages/RecordDetail'));
const Anomalies = lazy(() => import('@/pages/Anomalies'));
const Scenarios = lazy(() => import('@/pages/Scenarios'));
const Compare = lazy(() => import('@/pages/Compare'));
const Discounts = lazy(() => import('@/pages/Discounts'));
const Explore = lazy(() => import('@/pages/Explore'));
const AccountDetail = lazy(() => import('@/pages/AccountDetail'));
const FinalCompare = lazy(() => import('@/pages/FinalCompare'));
const Mining = lazy(() => import('@/pages/Mining'));
const Dimensions = lazy(() => import('@/pages/Dimensions'));
const Play = lazy(() => import('@/pages/Play'));
const Match = lazy(() => import('@/pages/Match'));

/** Protected routes: no session (or a password-recovery session) means back to the login page. */
function Guard() {
  const { loading, session, recovering } = useAuth();
  if (loading) return <div className="p-6"><Skeleton className="h-8 w-48" /></div>;
  if (!session || recovering) return <Navigate to="/login" replace />;
  return <AppLayout />;
}

export default function App() {
  return (
    <Suspense fallback={<div className="p-6"><Skeleton className="h-8 w-48" /></div>}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route element={<Guard />}>
          <Route index element={<Dashboard />} />
          <Route path="anomalies" element={<Anomalies />} />
          <Route path="transactions" element={<Transactions />} />
          <Route path="records/:id" element={<RecordDetail />} />
          <Route path="scenarios" element={<Scenarios />} />
          <Route path="compare" element={<Compare />} />
          <Route path="discounts" element={<Discounts />} />
          <Route path="explore" element={<Explore />} />
          <Route path="accounts/:key" element={<AccountDetail />} />
          <Route path="final" element={<FinalCompare />} />
          <Route path="mining" element={<Mining />} />
          <Route path="dimensions" element={<Dimensions />} />
          <Route path="play" element={<Play />} />
          <Route path="match" element={<Match />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}
