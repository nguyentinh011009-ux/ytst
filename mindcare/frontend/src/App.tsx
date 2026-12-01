import { useEffect } from 'react';
import {
  BrowserRouter,
  HashRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate
} from 'react-router-dom';
import { AuthProvider } from './auth/AuthContext';
import { Layout } from './components/Layout';
import { SpecialistShell } from './components/SpecialistShell';
import { AdminShell } from './components/AdminShell';
import { resolveMindCareBasePath } from './config/runtime';
import { HomePage } from './pages/student/HomePage';
import { ArticlesPage } from './pages/student/ArticlesPage';
import { ArticleDetailPage } from './pages/student/ArticleDetailPage';
import { SupportHubPage } from './pages/student/SupportHubPage';
import { SupportChatPage } from './pages/student/SupportChatPage';
import { SessionRoomPage } from './pages/student/SessionRoomPage';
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

const useHashRouter =
  import.meta.env.VITE_ROUTER_MODE === 'hash' ||
  (typeof window !== 'undefined' && window.location.hostname.endsWith('.github.io'));

function PortalQueryRedirect() {
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const portal = params.get('portal');
    if (portal === 'admin' && !location.pathname.startsWith('/admin')) {
      navigate('/admin', { replace: true });
    } else if (
      (portal === 'chuyen-vien' || portal === 'specialist') &&
      !location.pathname.startsWith('/chuyen-vien')
    ) {
      navigate('/chuyen-vien', { replace: true });
    }
  }, [location.pathname, navigate]);

  return null;
}

function MindCareRoutes() {
  return (
    <>
      <PortalQueryRedirect />
      <Routes>
        {/* Separated Admin Portal (/mindcare/admin/*) */}
        <Route
          path="/admin"
          element={
            <AdminShell>
              <AdminDashboardPage />
            </AdminShell>
          }
        />
        <Route
          path="/admin/specialists"
          element={
            <AdminShell>
              <AdminSpecialistsPage />
            </AdminShell>
          }
        />
        <Route
          path="/admin/tickets"
          element={
            <AdminShell>
              <AdminTicketsPage />
            </AdminShell>
          }
        />
        <Route
          path="/admin/articles"
          element={
            <AdminShell>
              <AdminArticlesPage />
            </AdminShell>
          }
        />
        <Route
          path="/admin/settings"
          element={
            <AdminShell>
              <AdminSettingsPage />
            </AdminShell>
          }
        />
        <Route
          path="/admin/logs"
          element={
            <AdminShell>
              <AdminLogsPage />
            </AdminShell>
          }
        />

        {/* Separated Specialist Portal (/mindcare/chuyen-vien/*) */}
        <Route
          path="/chuyen-vien"
          element={
            <SpecialistShell>
              <SpecialistDashboardPage />
            </SpecialistShell>
          }
        />
        <Route
          path="/chuyen-vien/sessions"
          element={
            <SpecialistShell>
              <SpecialistSessionsPage />
            </SpecialistShell>
          }
        />
        <Route
          path="/chuyen-vien/session/:id"
          element={
            <SpecialistShell>
              <SessionRoomPage portal="specialist" />
            </SpecialistShell>
          }
        />
        <Route
          path="/chuyen-vien/tickets"
          element={
            <SpecialistShell>
              <SpecialistTicketsPage />
            </SpecialistShell>
          }
        />
        <Route
          path="/chuyen-vien/profile"
          element={
            <SpecialistShell>
              <SpecialistProfilePage />
            </SpecialistShell>
          }
        />

        {/* Legacy /specialist aliases */}
        <Route path="/specialist" element={<Navigate to="/chuyen-vien" replace />} />
        <Route path="/specialist/sessions" element={<Navigate to="/chuyen-vien/sessions" replace />} />
        <Route path="/specialist/tickets" element={<Navigate to="/chuyen-vien/tickets" replace />} />
        <Route path="/specialist/profile" element={<Navigate to="/chuyen-vien/profile" replace />} />

        {/* Separated Student & Public Portal (/mindcare/*) */}
        <Route
          path="/"
          element={
            <Layout>
              <HomePage />
            </Layout>
          }
        />
        <Route
          path="/articles"
          element={
            <Layout>
              <ArticlesPage />
            </Layout>
          }
        />
        <Route
          path="/articles/:id"
          element={
            <Layout>
              <ArticleDetailPage />
            </Layout>
          }
        />
        <Route
          path="/support"
          element={
            <Layout>
              <SupportHubPage />
            </Layout>
          }
        />
        <Route
          path="/support/chat"
          element={
            <Layout>
              <SupportChatPage />
            </Layout>
          }
        />
        {/* Clean aliases for legacy /chat, /counseling, /tickets bookmarks */}
        <Route
          path="/chat"
          element={
            <Layout>
              <SupportChatPage />
            </Layout>
          }
        />
        <Route
          path="/counseling"
          element={
            <Layout>
              <SupportHubPage />
            </Layout>
          }
        />
        <Route
          path="/tickets"
          element={
            <Layout>
              <SupportHubPage />
            </Layout>
          }
        />
        <Route
          path="/session/:id"
          element={
            <Layout>
              <SessionRoomPage portal="student" />
            </Layout>
          }
        />
        <Route
          path="/privacy"
          element={
            <Layout>
              <PrivacyPage />
            </Layout>
          }
        />

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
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
