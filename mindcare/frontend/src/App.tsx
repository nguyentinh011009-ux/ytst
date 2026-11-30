import { BrowserRouter, HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './auth/AuthContext';
import { Layout } from './components/Layout';
import { resolveMindCareBasePath } from './config/runtime';
import { HomePage } from './pages/student/HomePage';
import { ArticlesPage } from './pages/student/ArticlesPage';
import { ArticleDetailPage } from './pages/student/ArticleDetailPage';
import { AIChatPage } from './pages/student/AIChatPage';
import { CounselingHubPage } from './pages/student/CounselingHubPage';
import { SessionRoomPage } from './pages/student/SessionRoomPage';
import { TicketsPage } from './pages/student/TicketsPage';
import { PrivacyPage } from './pages/student/PrivacyPage';
import { SpecialistDashboardPage } from './pages/specialist/SpecialistDashboardPage';
import { SpecialistTicketsPage } from './pages/specialist/SpecialistTicketsPage';
import { SpecialistSessionsPage } from './pages/specialist/SpecialistSessionsPage';
import { SpecialistProfilePage } from './pages/specialist/SpecialistProfilePage';
import { AdminDashboardPage } from './pages/admin/AdminDashboardPage';
import { AdminSpecialistsPage } from './pages/admin/AdminSpecialistsPage';
import { AdminTicketsPage } from './pages/admin/AdminTicketsPage';
import { AdminArticlesPage } from './pages/admin/AdminArticlesPage';
import { AdminSettingsPage } from './pages/admin/AdminSettingsPage';
import { AdminLogsPage } from './pages/admin/AdminLogsPage';

const useHashRouter = import.meta.env.VITE_ROUTER_MODE === 'hash';

function MindCareRoutes() {
  return (
    <Layout>
      <Routes>
        {/* Student & Public Routes */}
        <Route path="/" element={<HomePage />} />
        <Route path="/articles" element={<ArticlesPage />} />
        <Route path="/articles/:id" element={<ArticleDetailPage />} />
        <Route path="/chat" element={<AIChatPage />} />
        <Route path="/counseling" element={<CounselingHubPage />} />
        <Route path="/session/:id" element={<SessionRoomPage />} />
        <Route path="/tickets" element={<TicketsPage />} />
        <Route path="/privacy" element={<PrivacyPage />} />

        {/* Specialist Routes */}
        <Route path="/specialist" element={<SpecialistDashboardPage />} />
        <Route path="/specialist/tickets" element={<SpecialistTicketsPage />} />
        <Route path="/specialist/sessions" element={<SpecialistSessionsPage />} />
        <Route path="/specialist/profile" element={<SpecialistProfilePage />} />

        {/* Admin Routes */}
        <Route path="/admin" element={<AdminDashboardPage />} />
        <Route path="/admin/specialists" element={<AdminSpecialistsPage />} />
        <Route path="/admin/tickets" element={<AdminTicketsPage />} />
        <Route path="/admin/articles" element={<AdminArticlesPage />} />
        <Route path="/admin/settings" element={<AdminSettingsPage />} />
        <Route path="/admin/logs" element={<AdminLogsPage />} />

        {/* Fallback */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Layout>
  );
}

export function App() {
  return (
    <AuthProvider>
      {useHashRouter ? (
        <HashRouter>
          <MindCareRoutes />
        </HashRouter>
      ) : (
        <BrowserRouter basename={resolveMindCareBasePath()}>
          <MindCareRoutes />
        </BrowserRouter>
      )}
    </AuthProvider>
  );
}

export default App;
