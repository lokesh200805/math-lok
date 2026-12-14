import React, { Suspense, lazy, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { StorageProvider } from './context/StorageContext';
import { ToastProvider } from './context/ToastContext';
import { AppShell } from './components/layout/AppShell';
import { QuickCaptureModal } from './components/modals/QuickCaptureModal';
import { AuthPage } from './pages/AuthPage';
import { DashboardPage } from './pages/DashboardPage';

const StoriesPage = lazy(() => import('./pages/StoriesPage').then((m) => ({ default: m.StoriesPage })));
const FilesPage = lazy(() => import('./pages/FilesPage').then((m) => ({ default: m.FilesPage })));
const NotesPage = lazy(() => import('./pages/NotesPage').then((m) => ({ default: m.NotesPage })));
const MathLibraryPage = lazy(() => import('./pages/MathLibraryPage').then((m) => ({ default: m.MathLibraryPage })));
const FormulasPage = lazy(() => import('./pages/FormulasPage').then((m) => ({ default: m.FormulasPage })));
const WorkspacePage = lazy(() => import('./pages/WorkspacePage').then((m) => ({ default: m.WorkspacePage })));
const FavouritesPage = lazy(() => import('./pages/FavouritesPage').then((m) => ({ default: m.FavouritesPage })));
const RecentlyViewedPage = lazy(() => import('./pages/RecentlyViewedPage').then((m) => ({ default: m.RecentlyViewedPage })));
const TrashPage = lazy(() => import('./pages/TrashPage').then((m) => ({ default: m.TrashPage })));
const SettingsPage = lazy(() => import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })));
const KnowledgeGraphPage = lazy(() => import('./pages/KnowledgeGraphPage').then((m) => ({ default: m.KnowledgeGraphPage })));
const SearchPage = lazy(() => import('./pages/SearchPage').then((m) => ({ default: m.SearchPage })));
const TimelinePage = lazy(() => import('./pages/TimelinePage').then((m) => ({ default: m.TimelinePage })));

const RouteFallback: React.FC = () => (
  <div className="space-y-4">
    <div className="h-24 rounded-2xl math-card animate-pulse" />
    <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
      <div className="h-40 rounded-2xl math-card animate-pulse" />
      <div className="h-40 rounded-2xl math-card animate-pulse" />
      <div className="h-40 rounded-2xl math-card animate-pulse" />
    </div>
  </div>
);

const ProtectedWorkspace: React.FC = () => {
  const { user, loading, recoveryMode } = useAuth();
  const [quickCaptureOpen, setQuickCaptureOpen] = useState(false);

  if (loading) {
    return (
      <div className="min-h-dvh flex flex-col items-center justify-center bg-[#071426] text-slate-200 gap-3">
        <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-[#2979FF] to-[#35D5F2] flex items-center justify-center text-2xl font-bold animate-pulse">
          ∞
        </div>
        <div className="font-mono text-xs tracking-widest text-[#35D5F2]">
          INITIALIZING MATH LOK UNIVERSE...
        </div>
      </div>
    );
  }

  if (!user || recoveryMode) {
    return <AuthPage />;
  }

  return (
    <AppShell onOpenQuickCapture={() => setQuickCaptureOpen(true)}>
      <Suspense fallback={<RouteFallback />}>
        <Routes>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/stories" element={<StoriesPage />} />
          <Route path="/files" element={<FilesPage />} />
          <Route path="/notes" element={<NotesPage />} />
          <Route path="/math-library" element={<MathLibraryPage />} />
          <Route path="/formulas" element={<FormulasPage />} />
          <Route path="/workspace" element={<WorkspacePage />} />
          <Route path="/favourites" element={<FavouritesPage />} />
          <Route path="/recent" element={<RecentlyViewedPage />} />
          <Route path="/trash" element={<TrashPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/graph" element={<KnowledgeGraphPage />} />
          <Route path="/search" element={<SearchPage />} />
          <Route path="/timeline" element={<TimelinePage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>

      <QuickCaptureModal
        open={quickCaptureOpen}
        onClose={() => setQuickCaptureOpen(false)}
      />
    </AppShell>
  );
};

export function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <StorageProvider>
            <Routes>
              <Route path="/auth" element={<ProtectedWorkspace />} />
              <Route path="/*" element={<ProtectedWorkspace />} />
            </Routes>
          </StorageProvider>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  );
}

export default App;
