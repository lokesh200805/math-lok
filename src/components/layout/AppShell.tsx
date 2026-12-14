import React, { useEffect, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Clock,
  Compass,
  Download,
  FileText,
  FolderOpen,
  FunctionSquare,
  GitBranch,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Plus,
  Search,
  Settings,
  Sigma,
  Sparkles,
  Star,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useStorage } from '../../context/StorageContext';
import { formatBytes } from '../../lib/activity';
import { MathBackground } from '../math/MathBackground';
import { GlobalSearchBar } from '../search/GlobalSearchBar';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface AppShellProps {
  children: React.ReactNode;
  onOpenQuickCapture: () => void;
}

const SIDEBAR_ITEMS = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/stories', label: 'My Stories', icon: BookOpen },
  { to: '/files', label: 'My Files', icon: FolderOpen },
  { to: '/notes', label: 'My Notes', icon: FileText },
  { to: '/math-library', label: 'Mathematics Library', icon: Sigma },
  { to: '/formulas', label: 'Formula Collection', icon: FunctionSquare },
  { to: '/workspace', label: 'Mathematical Workspace', icon: Compass },
  { to: '/favourites', label: 'Favourites', icon: Star },
  { to: '/recent', label: 'Recently Viewed', icon: Clock },
  { to: '/trash', label: 'Trash / Recycle Bin', icon: Trash2 },
  { to: '/settings', label: 'Settings', icon: Settings },
] as const;

export const AppShell: React.FC<AppShellProps> = ({
  children,
  onOpenQuickCapture,
}) => {
  const { user, profile, signOut, updateProfile } = useAuth();
  const { summary } = useStorage();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    setMobileDrawerOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const handleInstallPwa = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const result = await installPrompt.userChoice;
    if (result.outcome === 'accepted') {
      setInstallPrompt(null);
    }
  };

  const isDark = profile?.theme !== 'light';

  const toggleTheme = () => {
    updateProfile({ theme: isDark ? 'light' : 'dark' });
  };

  return (
    <div className="relative min-h-dvh flex flex-col md:flex-row">
      <MathBackground />

      {/* Desktop Sidebar */}
      <aside
        className={`hidden md:flex flex-col sticky top-0 h-dvh z-30 border-r border-[#35D5F2]/15 math-panel transition-all duration-200 ${
          collapsed ? 'w-[76px]' : 'w-68'
        }`}
      >
        <div className="flex items-center justify-between gap-2 px-4 py-4 border-b border-[#35D5F2]/15">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="flex items-center gap-2.5 min-w-0 text-left"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#2979FF] to-[#35D5F2] text-white font-display font-bold text-lg shadow-lg shadow-blue-500/25">
              ∞
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <div className="font-display text-base font-bold tracking-wide truncate">
                  MATH LOK <span className="text-[#D6B46A]">∞</span>
                </div>
                <div className="text-[11px] text-slate-400 truncate">Knowledge Universe</div>
              </div>
            )}
          </button>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-[#2979FF]/15 hover:text-[#35D5F2] transition"
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-1">
          {SIDEBAR_ITEMS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              title={collapsed ? label : undefined}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                  isActive
                    ? 'bg-gradient-to-r from-[#2979FF]/25 to-[#35D5F2]/15 text-[#35D5F2] border border-[#35D5F2]/30 shadow-sm'
                    : 'text-slate-400 hover:text-[var(--text-primary)] hover:bg-slate-800/35'
                } ${collapsed ? 'justify-center px-2' : ''}`
              }
            >
              <Icon className="h-4 w-4 shrink-0" />
              {!collapsed && <span className="truncate">{label}</span>}
            </NavLink>
          ))}

          {!collapsed && (
            <div className="pt-3 mt-3 border-t border-[#35D5F2]/15 space-y-1">
              <div className="px-3 pb-1 text-[10px] font-mono uppercase tracking-widest text-slate-500">
                Universe Tools
              </div>
              <NavLink
                to="/graph"
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-xl px-3 py-2 text-sm transition ${
                    isActive
                      ? 'bg-[#D6B46A]/15 text-[#D6B46A] border border-[#D6B46A]/30'
                      : 'text-slate-400 hover:text-[var(--text-primary)] hover:bg-slate-800/35'
                  }`
                }
              >
                <GitBranch className="h-4 w-4 shrink-0" />
                <span>Knowledge Graph</span>
              </NavLink>
              <NavLink
                to="/timeline"
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-xl px-3 py-2 text-sm transition ${
                    isActive
                      ? 'bg-[#D6B46A]/15 text-[#D6B46A] border border-[#D6B46A]/30'
                      : 'text-slate-400 hover:text-[var(--text-primary)] hover:bg-slate-800/35'
                  }`
                }
              >
                <History className="h-4 w-4 shrink-0" />
                <span>Universal Timeline</span>
              </NavLink>
            </div>
          )}
        </nav>

        <div className="border-t border-[#35D5F2]/15 p-3 space-y-2.5">
          {!collapsed && (
            <button
              type="button"
              onClick={() => navigate('/settings')}
              className="w-full text-left rounded-xl bg-slate-900/45 px-3 py-2 border border-[#35D5F2]/15 hover:border-[#35D5F2]/40 transition space-y-1.5"
            >
              <div className="flex items-center justify-between text-[11px] font-mono">
                <span className="text-slate-400">Cloud Storage</span>
                <span className="text-[#35D5F2]">
                  {formatBytes(summary.usedBytes)} / {formatBytes(summary.quotaBytes)}
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-[#2979FF] to-[#35D5F2]"
                  style={{ width: `${summary.usedBytes > 0 ? Math.max(3, summary.usagePercent) : 0}%` }}
                />
              </div>
            </button>
          )}

          {!collapsed && (
            <div className="flex items-center gap-2.5 rounded-xl bg-slate-900/35 px-2.5 py-2 border border-[#35D5F2]/10">
              <div className="h-8 w-8 rounded-lg bg-[#2979FF]/25 border border-[#35D5F2]/30 flex items-center justify-center text-xs font-bold text-[#35D5F2]">
                {(profile?.display_name ?? user?.email ?? 'M')[0].toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold truncate">
                  {profile?.display_name ?? 'Mathematician'}
                </div>
                <div className="text-[11px] text-slate-400 truncate">{user?.email}</div>
              </div>
            </div>
          )}
          <div className={`flex items-center gap-1.5 ${collapsed ? 'flex-col' : ''}`}>
            <button
              type="button"
              onClick={toggleTheme}
              title={isDark ? 'Switch to Mathematical Light Mode' : 'Switch to Mathematical Dark Mode'}
              className="flex-1 flex items-center justify-center gap-1.5 rounded-xl border border-[#35D5F2]/20 py-2 px-2 text-xs text-slate-300 hover:bg-[#2979FF]/15 transition"
            >
              {isDark ? <Sun className="h-3.5 w-3.5 text-[#D6B46A]" /> : <Moon className="h-3.5 w-3.5 text-[#2979FF]" />}
              {!collapsed && <span>{isDark ? 'Light' : 'Dark'}</span>}
            </button>
            <button
              type="button"
              onClick={signOut}
              title="Sign out"
              className="flex items-center justify-center gap-1.5 rounded-xl border border-rose-500/25 py-2 px-2.5 text-xs text-rose-400 hover:bg-rose-500/15 transition"
            >
              <LogOut className="h-3.5 w-3.5" />
              {!collapsed && <span>Logout</span>}
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="relative flex-1 flex flex-col min-w-0">
        {/* Prominent Top Header with Global Search Bar (Desktop + Mobile) */}
        <header className="sticky top-0 z-30 border-b border-[#35D5F2]/15 math-panel px-3 sm:px-6 py-2.5">
          <div className="flex flex-wrap md:flex-nowrap items-center justify-between gap-2.5 max-w-7xl mx-auto">
            {/* Left Mobile Brand + Menu */}
            <div className="flex items-center gap-2 shrink-0 md:hidden">
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(true)}
                aria-label="Open navigation menu"
                className="rounded-xl p-2 text-slate-300 hover:bg-[#2979FF]/15"
              >
                <Menu className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={() => navigate('/')}
                className="flex items-center gap-2 min-w-0"
              >
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-[#2979FF] to-[#35D5F2] text-white font-bold text-sm">
                  ∞
                </span>
                <span className="font-display font-bold text-sm tracking-wide truncate">
                  MATH LOK
                </span>
              </button>
            </div>

            {/* Right Actions (on Mobile top row; on Desktop far right via order) */}
            <div className="flex items-center gap-2 shrink-0 md:order-3">
              {installPrompt && (
                <button
                  type="button"
                  onClick={handleInstallPwa}
                  className="flex items-center gap-1.5 rounded-xl bg-[#D6B46A]/20 border border-[#D6B46A]/45 px-2.5 py-1.5 text-xs font-semibold text-[#D6B46A] hover:bg-[#D6B46A]/30 transition"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Install</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => navigate('/graph')}
                title="Knowledge Graph"
                className="hidden sm:flex items-center gap-1.5 rounded-xl border border-[#35D5F2]/20 px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:border-[#35D5F2]/50 hover:text-[#35D5F2] transition"
              >
                <GitBranch className="h-3.5 w-3.5 text-[#35D5F2]" />
                <span className="hidden lg:inline">Graph</span>
              </button>

              <button
                type="button"
                onClick={onOpenQuickCapture}
                className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#2979FF] to-[#35D5F2] px-3 py-1.5 text-xs sm:text-sm font-semibold text-white shadow-lg shadow-blue-500/25 hover:brightness-110 active:scale-[0.98] transition"
              >
                <Plus className="h-4 w-4" />
                <span>Quick Capture</span>
              </button>
            </div>

            {/* Prominent Top Global Search Bar (Full width on Mobile row 2, centered flex-1 on Desktop) */}
            <div className="w-full md:flex-1 md:max-w-2xl md:order-2">
              <GlobalSearchBar />
            </div>
          </div>
        </header>

        {/* Page Body */}
        <main className="flex-1 px-3 sm:px-6 lg:px-8 py-5 pb-24 md:pb-8 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 border-t border-[#35D5F2]/20 math-panel pb-safe">
        <div className="grid grid-cols-5 items-center h-15">
          {[
            { to: '/', label: 'Home', icon: LayoutDashboard },
            { to: '/stories', label: 'Stories', icon: BookOpen },
            { to: '/files', label: 'Files', icon: FolderOpen },
            { to: '/notes', label: 'Notes', icon: FileText },
          ].map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                `flex flex-col items-center justify-center gap-0.5 py-1.5 text-[11px] font-medium transition ${
                  isActive ? 'text-[#35D5F2]' : 'text-slate-400'
                }`
              }
            >
              <Icon className="h-5 w-5" />
              <span>{label}</span>
            </NavLink>
          ))}
          <button
            type="button"
            onClick={() => setMobileDrawerOpen(true)}
            className="flex flex-col items-center justify-center gap-0.5 py-1.5 text-[11px] font-medium text-[#D6B46A]"
          >
            <Sparkles className="h-5 w-5" />
            <span>Universe</span>
          </button>
        </div>
      </nav>

      {/* Mobile Slide-Over Universe Drawer */}
      {mobileDrawerOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-slate-950/75 backdrop-blur-sm"
            onClick={() => setMobileDrawerOpen(false)}
          />
          <div className="relative z-10 flex w-72 max-w-[85vw] flex-col math-panel border-r border-[#35D5F2]/25 h-full">
            <div className="flex items-center justify-between px-4 py-4 border-b border-[#35D5F2]/15">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-[#2979FF] to-[#35D5F2] text-white font-bold">
                  ∞
                </div>
                <div>
                  <div className="font-display font-bold text-sm">MATH LOK ∞</div>
                  <div className="text-[11px] text-slate-400 truncate max-w-[150px]">
                    {profile?.display_name ?? user?.email}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(false)}
                aria-label="Close navigation menu"
                className="rounded-lg p-1.5 text-slate-400 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-1">
              {SIDEBAR_ITEMS.map(({ to, label, icon: Icon }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={to === '/'}
                  className={({ isActive }) =>
                    `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium ${
                      isActive
                        ? 'bg-[#2979FF]/20 text-[#35D5F2] border border-[#35D5F2]/30'
                        : 'text-slate-300 hover:bg-slate-800/40'
                    }`
                  }
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{label}</span>
                </NavLink>
              ))}
              <div className="pt-2 mt-2 border-t border-[#35D5F2]/15 space-y-1">
                <NavLink
                  to="/graph"
                  className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-[#D6B46A] hover:bg-slate-800/40"
                >
                  <GitBranch className="h-4 w-4" />
                  <span>Knowledge Graph</span>
                </NavLink>
                <NavLink
                  to="/timeline"
                  className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-[#D6B46A] hover:bg-slate-800/40"
                >
                  <History className="h-4 w-4" />
                  <span>Universal Timeline</span>
                </NavLink>
                <NavLink
                  to="/search"
                  className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-[#35D5F2] hover:bg-slate-800/40"
                >
                  <Search className="h-4 w-4" />
                  <span>Smart Search</span>
                </NavLink>
              </div>
            </div>

            <div className="border-t border-[#35D5F2]/15 p-3 flex items-center gap-2">
              <button
                type="button"
                onClick={toggleTheme}
                className="flex-1 flex items-center justify-center gap-1.5 rounded-xl border border-[#35D5F2]/25 py-2 text-xs font-medium"
              >
                {isDark ? <Sun className="h-4 w-4 text-[#D6B46A]" /> : <Moon className="h-4 w-4 text-[#2979FF]" />}
                <span>{isDark ? 'Light Mode' : 'Dark Mode'}</span>
              </button>
              <button
                type="button"
                onClick={signOut}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-rose-500/30 px-3 py-2 text-xs font-medium text-rose-400"
              >
                <LogOut className="h-4 w-4" />
                <span>Logout</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
