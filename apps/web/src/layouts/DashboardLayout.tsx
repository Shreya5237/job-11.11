import React, { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bell,
  Bot,
  Briefcase,
  CheckCheck,
  Compass,
  FileCheck2,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Pause,
  Play,
  Settings,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import { useApp } from '@/hooks/useAppContext';
import { Badge } from '@/components/ui/Feedback';
import { Button } from '@/components/ui/Button';

const NAV_ITEMS = [
  { to: '/dashboard', label: 'Overview', icon: LayoutDashboard },
  { to: '/discover', label: 'Discover Jobs', icon: Compass },
  { to: '/approvals', label: 'Approval Center', icon: FileCheck2 },
  { to: '/applications', label: 'My Applications', icon: Briefcase },
  { to: '/responses', label: 'Responses', icon: MessageSquare },
  { to: '/sambo', label: 'Sambo AI', icon: Sparkles },
  { to: '/resume', label: 'My Resume', icon: FileText },
  { to: '/preferences', label: 'Preferences', icon: SlidersHorizontal },
  { to: '/settings', label: 'Settings', icon: Settings },
] as const;

export function DashboardLayout() {
  const { user, profile, services, isSupabaseMode, signOut } = useApp();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  const { data: agentSettings } = useQuery({
    queryKey: ['agentSettings', user?.id],
    queryFn: () => services.samboAgentService.getSettings(user!.id),
    enabled: Boolean(user?.id),
  });

  const { data: extConnection } = useQuery({
    queryKey: ['extensionConnection', user?.id],
    queryFn: () => services.linkedInService.getConnection(user!.id),
    enabled: Boolean(user?.id),
  });

  const { data: notifications = [] } = useQuery({
    queryKey: ['notifications', user?.id],
    queryFn: () => services.notificationService.list(user!.id),
    enabled: Boolean(user?.id),
  });

  const unreadCount = notifications.filter((n) => !n.read).length;

  const toggleSamboStatus = async () => {
    if (!user) return;
    const nextStatus = agentSettings?.status === 'active' ? 'paused' : 'active';
    await services.samboAgentService.setAgentStatus(user.id, nextStatus);
    queryClient.invalidateQueries({ queryKey: ['agentSettings', user.id] });
  };

  const handleMarkAllRead = async () => {
    if (!user) return;
    await services.notificationService.markAllRead(user.id);
    queryClient.invalidateQueries({ queryKey: ['notifications', user.id] });
  };

  const displayName = profile?.fullName || user?.fullName || user?.email?.split('@')[0] || 'Student';
  const extState = extConnection?.connectionState ?? 'Disconnected';
  const lastSync = extConnection?.lastSyncAt
    ? new Date(extConnection.lastSyncAt).toLocaleString()
    : 'Not synced yet';

  return (
    <div className="flex min-h-screen bg-[#F8FAFC] text-[#172033]">
      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-60 transform border-r border-slate-200 bg-white transition-transform lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-100 px-5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#635BFF] text-white">
              <Bot className="h-4 w-4" />
            </div>
            <span className="text-base font-bold tracking-tight">jobs$11:11</span>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="rounded-md p-1 text-[#64748B] lg:hidden cursor-pointer"
            aria-label="Close navigation"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="space-y-1 p-3" aria-label="Main navigation">
          {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              onClick={() => setMobileMenuOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-[#635BFF]/10 text-[#635BFF]'
                    : 'text-[#64748B] hover:bg-slate-50 hover:text-[#172033]'
                }`
              }
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="mt-auto border-t border-slate-100 p-3">
          <button
            type="button"
            onClick={async () => {
              await signOut();
              navigate('/');
            }}
            className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-[#64748B] hover:bg-slate-50 hover:text-[#DC2626] cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 px-4 py-3 backdrop-blur-xs sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="rounded-lg border border-slate-200 p-2 text-[#64748B] lg:hidden cursor-pointer"
                aria-label="Open menu"
              >
                <Menu className="h-4 w-4" />
              </button>
              <div>
                <h1 className="text-base font-semibold text-[#172033] sm:text-lg">
                  Welcome back, {displayName}
                </h1>
                <p className="text-xs text-[#64748B]">
                  Sambo is ready to help you with your job search.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {!isSupabaseMode && (
                <Badge variant="warning">Local Sandbox</Badge>
              )}

              <Badge
                variant={
                  agentSettings?.status === 'active'
                    ? 'success'
                    : agentSettings?.status === 'paused'
                      ? 'warning'
                      : 'outline'
                }
              >
                Sambo: {agentSettings?.status ?? 'inactive'}
              </Badge>

              <Badge
                variant={
                  extState === 'Connected' || extState === 'LinkedIn Session Available'
                    ? 'accent'
                    : extState === 'Needs Attention'
                      ? 'warning'
                      : 'outline'
                }
                title={`Last sync: ${lastSync}`}
              >
                Ext: {extState}
              </Badge>

              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={toggleSamboStatus}
              >
                {agentSettings?.status === 'active' ? (
                  <>
                    <Pause className="h-3.5 w-3.5" /> Pause Sambo
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5" /> Resume Sambo
                  </>
                )}
              </Button>

              {/* Notification Center Trigger */}
              <div className="relative">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  aria-label="Notifications"
                  onClick={() => setNotifOpen((o) => !o)}
                  className="relative"
                >
                  <Bell className="h-4 w-4" />
                  {unreadCount > 0 && (
                    <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-[#635BFF] px-1 text-[10px] font-bold text-white">
                      {unreadCount}
                    </span>
                  )}
                </Button>

                {notifOpen && (
                  <div className="absolute right-0 mt-2 w-80 rounded-xl border border-slate-200 bg-white shadow-lg">
                    <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2.5">
                      <span className="text-xs font-semibold text-[#172033]">Notifications</span>
                      {unreadCount > 0 && (
                        <button
                          type="button"
                          onClick={handleMarkAllRead}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-[#635BFF] hover:underline cursor-pointer"
                        >
                          <CheckCheck className="h-3 w-3" /> Mark all read
                        </button>
                      )}
                    </div>
                    <div className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
                      {notifications.length === 0 ? (
                        <div className="px-4 py-6 text-center text-xs text-[#64748B]">
                          No notifications yet.
                        </div>
                      ) : (
                        notifications.map((n) => (
                          <button
                            key={n.id}
                            type="button"
                            onClick={async () => {
                              if (user && !n.read) {
                                await services.notificationService.markRead(user.id, n.id);
                                queryClient.invalidateQueries({ queryKey: ['notifications', user.id] });
                              }
                              setNotifOpen(false);
                              if (n.actionUrl) navigate(n.actionUrl);
                            }}
                            className={`w-full px-4 py-3 text-left transition hover:bg-slate-50 cursor-pointer ${
                              !n.read ? 'bg-[#635BFF]/[0.03]' : ''
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-[#172033]">{n.title}</span>
                              {!n.read && <span className="h-2 w-2 rounded-full bg-[#635BFF]" />}
                            </div>
                            <p className="mt-0.5 text-xs text-[#64748B]">{n.message}</p>
                            <span className="mt-1 block text-[10px] text-slate-400">
                              {new Date(n.createdAt).toLocaleString()}
                            </span>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="mt-1.5 flex items-center gap-4 text-[11px] text-[#64748B]">
            <span>Last synchronization: {lastSync}</span>
            <span>Timezone: {profile?.timezone ?? 'Asia/Kolkata'}</span>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
