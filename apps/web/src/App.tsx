import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AppProvider, useApp } from '@/hooks/useAppContext';
import { OnboardingChatbotPage } from '@/pages/OnboardingPage';
import { DashboardLayout } from '@/layouts/DashboardLayout';
import { OverviewPage } from '@/pages/OverviewPage';
import { DiscoverJobsPage } from '@/pages/DiscoverJobsPage';
import { ApprovalCenterPage } from '@/pages/ApprovalCenterPage';
import { ApplicationsPage } from '@/pages/ApplicationsPage';
import { ResponsesPage } from '@/pages/ResponsesPage';
import { SamboChatPage } from '@/pages/SamboChatPage';
import { ResumePage } from '@/pages/ResumePage';
import { PreferencesPage } from '@/pages/PreferencesPage';
import { SettingsPage } from '@/pages/SettingsPage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      retry: 1,
    },
  },
});

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loadingAuth } = useApp();
  if (loadingAuth) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] text-sm text-[#64748B]">
        Loading jobs$11:11...
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/" replace />;
  }
  return <>{children}</>;
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AppProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<OnboardingChatbotPage />} />
            <Route path="/onboarding" element={<OnboardingChatbotPage />} />

            <Route
              element={
                <ProtectedRoute>
                  <DashboardLayout />
                </ProtectedRoute>
              }
            >
              <Route path="/dashboard" element={<OverviewPage />} />
              <Route path="/discover" element={<DiscoverJobsPage />} />
              <Route path="/approvals" element={<ApprovalCenterPage />} />
              <Route path="/applications" element={<ApplicationsPage />} />
              <Route path="/responses" element={<ResponsesPage />} />
              <Route path="/sambo" element={<SamboChatPage />} />
              <Route path="/resume" element={<ResumePage />} />
              <Route path="/preferences" element={<PreferencesPage />} />
              <Route path="/settings" element={<SettingsPage />} />
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AppProvider>
    </QueryClientProvider>
  );
}

export default App;
