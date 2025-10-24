import { useState } from 'react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import AuthPage from './pages/AuthPage';
import PaymentPage from './pages/PaymentPage';
import Dashboard from './pages/Dashboard';
import ChatPage from './pages/ChatPage';
import BillingPage from './pages/BillingPage';
import ProfilePage from './pages/ProfilePage';
import Layout from './components/Layout';

function AppContent() {
  const { user, profile, loading } = useAuth();
  const [currentPage, setCurrentPage] = useState<'dashboard' | 'chat' | 'billing' | 'profile'>('dashboard');

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-slate-600">Loading...</div>
      </div>
    );
  }

  if (!user || !profile) {
    return <AuthPage />;
  }

  if (profile.subscription_status !== 'active') {
    return <PaymentPage />;
  }

  return (
    <Layout currentPage={currentPage} onNavigate={setCurrentPage}>
      {currentPage === 'dashboard' && <Dashboard />}
      {currentPage === 'chat' && <ChatPage />}
      {currentPage === 'billing' && <BillingPage />}
      {currentPage === 'profile' && <ProfilePage />}
    </Layout>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  );
}
