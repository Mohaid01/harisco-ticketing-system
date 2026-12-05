import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type {
  ActiveTab,
  AdminTicket,
  AdminTicketCategory,
  AdminTicketStatus,
  AppUser,
  AssetTimelineImage,
  AssetTimelineNode,
  Inventory,
  InventoryCategory,
  InventoryEntity,
  InventoryStatus,
  CreateExternalUserResponse,
  HSECategory,
  HSEStatus,
  HSETicket,
  Notice,
  TaggedUserRef,
  Ticket,
  TicketStatus,
  TicketType,
  UserRole,
} from './types';

import { AdminTicketDetails } from './components/AdminTicketDetails';
import { AdminTicketList } from './components/AdminTicketList';
import { AssetDetails } from './components/AssetDetails';
import { Attendance } from './components/Attendance';
import { ExternalUserManagement } from './components/ExternalUserManagement';
import { FactoryUserManagement } from './components/FactoryUserManagement';
import { FieldUserManagement } from './components/FieldUserManagement';
import { HSETicketDetails } from './components/HSETicketDetails';
import { HSETicketList } from './components/HSETicketList';
import { AssignInventoryModal } from './components/Modals/AssignInventoryModal';
import { ChangePasswordModal } from './components/Modals/ChangePasswordModal';
import { CreateNoticeModal } from './components/Modals/CreateNoticeModal';
import { EditNoticeModal } from './components/Modals/EditNoticeModal';
import { NewAdminTicketModal } from './components/Modals/NewAdminTicketModal';
import { NewHSETicketModal } from './components/Modals/NewHSETicketModal';
import { NewTicketModal } from './components/Modals/NewTicketModal';
import { RegisterInventoryModal } from './components/Modals/RegisterInventoryModal';
import { NonHqUserManagement } from './components/NonHqUserManagement';
import { PasswordReset } from './components/PasswordReset';
import { Header } from './components/Sidebar';
import { TicketDetails, type TicketStatusUpdateOptions } from './components/TicketDetails';
import { TicketList } from './components/TicketList';
import { UserManagement } from './components/UserManagement';
import { ADMIN_TICKET_STATUS_LABELS, APP_TITLE, HSE_STATUS_LABELS, STATUS_LABELS } from './constants';
import { ActivityLog } from './tabs/ActivityLogs';
import { CVGenerator } from './tabs/CVGenerator';
import { DocumentGenerator } from './tabs/DocumentGenerator';
import { InventoryTab } from './tabs/Inventory';
import { LeaveManagement } from './tabs/LeaveManagement';
import { Login } from './tabs/Login';
import { NoticeBoard } from './tabs/Noticeboard';
import { SiteDutyManagement } from './tabs/SiteDutyManagement';
import { generateDeviceId, isValidDeviceId } from './utils';

function canUserAccessTab(
  tab: ActiveTab,
  role: UserRole,
  department: string | undefined,
  cvGeneratorAllowed: boolean,
  docGeneratorAllowed: boolean
): boolean {
  switch (tab) {
    case 'noticeboard':
      return ['it', 'employee', 'manager', 'executive', 'non_hq_user', 'field_user'].includes(role);
    case 'tickets':
      return ['it', 'employee', 'manager', 'executive', 'non_hq_user'].includes(role);
    case 'admin_tickets':
      return ['it', 'executive', 'manager', 'employee', 'non_hq_user'].includes(role);
    case 'hse_tickets':
      return role === 'executive' || department === 'HSE';
    case 'users':
      return role === 'it';
    case 'activity_log':
      return ['it', 'manager', 'executive'].includes(role) && department !== 'Staff';
    case 'attendance':
      return ['it', 'employee', 'manager', 'executive'].includes(role);
    case 'leaves':
      return ['it', 'employee', 'manager', 'executive'].includes(role);
    case 'site_duties':
      return ['it', 'employee', 'manager', 'executive'].includes(role) && department !== 'Staff';
    case 'cv_generator':
      return cvGeneratorAllowed;
    case 'document_generator':
      return docGeneratorAllowed;
    case 'factory_users':
      return role === 'it' || role === 'factory_it';
    case 'factory_attendance':
      return ['it', 'manager', 'factory_it', 'factory_manager', 'factory_employee'].includes(role);
    case 'external_users':
      return role === 'it';
    case 'field_users':
      return role === 'it';
    case 'non_hq_users':
      return role === 'it';
    case 'inventory':
      return ['it', 'manager', 'executive'].includes(role);
    default:
      return false;
  }
}

function getSafeFallbackTab(role: UserRole): ActiveTab {
  if (role === 'it' || role === 'manager' || role === 'executive') return 'noticeboard';
  if (role === 'employee' || role === 'non_hq_user') return 'noticeboard';
  if (role === 'factory_it' || role === 'factory_manager' || role === 'factory_employee') return 'factory_attendance';
  if (role === 'external') return 'cv_generator';
  return 'noticeboard';
}

function pathToTab(pathname: string): {
  tab: ActiveTab;
  ticketId: string | null;
  assetId: string | null;
  attendanceUserId?: string;
  attendanceView?: 'summary' | 'individual';
} {
  const trimmed = pathname.replace(/\/+$/, '');
  const parts = trimmed.split('/').filter(Boolean);

  const tabMap: Record<string, ActiveTab> = {
    noticeboard: 'noticeboard',
    tickets: 'tickets',
    'admin-tickets': 'admin_tickets',
    'hse-tickets': 'hse_tickets',
    users: 'users',
    'activity-log': 'activity_log',
    attendance: 'attendance',
    leaves: 'leaves',
    'site-duties': 'site_duties',
    'cv-generator': 'cv_generator',
    'document-generator': 'document_generator',
    'factory-users': 'factory_users',
    'factory-attendance': 'factory_attendance',
    'external-users': 'external_users',
    'field-users': 'field_users',
    'non-hq-users': 'non_hq_users',
    inventory: 'inventory',
  };

  if (parts.length === 0) return { tab: 'noticeboard', ticketId: null, assetId: null };

  const base = parts[0];
  const ticketId = (base === 'tickets' || base === 'admin-tickets') && parts[1] ? parts[1] : null;
  const assetId = base === 'inventory' && parts[1] ? parts[1] : null;

  if (base === 'tickets' || base === 'admin-tickets') {
    return { tab: tabMap[base] || 'noticeboard', ticketId, assetId: null };
  }

  if (base === 'inventory') {
    return { tab: 'inventory', ticketId: null, assetId };
  }

  if (base === 'attendance' || base === 'factory-attendance') {
    const urlParams = new URLSearchParams(window.location.search);
    const attendanceView = urlParams.get('view') as 'summary' | 'individual' | null;
    const attendanceUserId = urlParams.get('userId') || undefined;
    return {
      tab: tabMap[base] || 'noticeboard',
      ticketId: null,
      assetId: null,
      attendanceUserId,
      attendanceView: attendanceView || undefined,
    };
  }

  return { tab: tabMap[base] || 'noticeboard', ticketId: null, assetId: null };
}

function tabToPath(
  tab: ActiveTab,
  ticketId?: string | null,
  attendanceView?: 'summary' | 'individual',
  attendanceUserId?: string,
  assetId?: string | null
): string {
  const base = `/${tab.replace('_', '-')}`;
  if ((tab === 'tickets' || tab === 'admin_tickets' || tab === 'hse_tickets') && ticketId) {
    return `${base}/${ticketId}`;
  }
  if (tab === 'inventory' && assetId) {
    return `${base}/${assetId}`;
  }
  if (tab === 'attendance' || tab === 'factory_attendance') {
    const params = new URLSearchParams();
    if (attendanceView && attendanceView !== 'summary') params.set('view', attendanceView);
    if (attendanceUserId) params.set('userId', attendanceUserId);
    const query = params.toString();
    return query ? `${base}?${query}` : base;
  }
  return base;
}

function App() {
  const getInitialTab = (): {
    tab: ActiveTab;
    ticketId: string | null;
    assetId: string | null;
    attendanceUserId?: string;
    attendanceView?: 'summary' | 'individual';
  } => {
    if (typeof window !== 'undefined') {
      return pathToTab(window.location.pathname);
    }
    return { tab: 'noticeboard', ticketId: null, assetId: null };
  };

  const initialTab = getInitialTab();

  const [token, setToken] = useState<string | null>(localStorage.getItem('harisco_token'));
  const [notices, setNotices] = useState<Notice[]>([]);
  const [isCreateNoticeOpen, setIsCreateNoticeOpen] = useState(false);
  const [selectedNoticeId, setSelectedNoticeId] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<AppUser | null>(null);
  const [users, setUsers] = useState<AppUser[]>([]);
  const [factoryUsers, setFactoryUsers] = useState<AppUser[]>([]);
  const [externalUsers, setExternalUsers] = useState<AppUser[]>([]);
  const [fieldUsers, setFieldUsers] = useState<AppUser[]>([]);
  const [nonHqUsers, setNonHqUsers] = useState<AppUser[]>([]);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [activeTab, setActiveTab] = useState<ActiveTab>(initialTab.tab);
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(initialTab.ticketId);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isCreateModalOpen, setIsCreateModalOpen] = useState<boolean>(false);
  const [isPasswordModalOpen, setIsPasswordModalOpen] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [adminTickets, setAdminTickets] = useState<AdminTicket[]>([]);
  const [adminSearchQuery, setAdminSearchQuery] = useState<string>('');
  const [selectedAdminTicketId, setSelectedAdminTicketId] = useState<string | null>(initialTab.ticketId);
  const [isCreateAdminModalOpen, setIsCreateAdminModalOpen] = useState<boolean>(false);
  const [hseTickets, setHseTickets] = useState<HSETicket[]>([]);
  const [selectedHSETicketId, setSelectedHSETicketId] = useState<string | null>(null);
  const [hseSearchQuery, setHseSearchQuery] = useState<string>('');
  const [isCreateHSEModalOpen, setIsCreateHSEModalOpen] = useState<boolean>(false);
  const [attendanceViewMode, setAttendanceViewMode] = useState<'summary' | 'individual'>(
    initialTab.attendanceView || 'summary'
  );
  const [attendanceSelectedUserId, setAttendanceSelectedUserId] = useState<string | undefined>(
    initialTab.attendanceUserId
  );
  const attendanceSelectedUserIdRef = useRef(attendanceSelectedUserId);
  useEffect(() => {
    attendanceSelectedUserIdRef.current = attendanceSelectedUserId;
  });
  const [cvGeneratorAllowed, setCvGeneratorAllowed] = useState<boolean>(false);
  const [docGeneratorAllowed, setDocGeneratorAllowed] = useState<boolean>(false);

  // Inventory Tracking state
  const [inventory, setInventory] = useState<Inventory[]>([]);
  const [isRegisterInventoryModalOpen, setIsRegisterInventoryModalOpen] = useState<boolean>(false);
  const [selectedAssetId, setSelectedAssetId] = useState<string | null>(initialTab.assetId);
  const [assetTimelines, setAssetTimelines] = useState<Record<string, AssetTimelineNode[]>>({});
  const [assetTimelineLoading, setAssetTimelineLoading] = useState<boolean>(false);
  const [selectedInventoryIdForAssign, setSelectedInventoryIdForAssign] = useState<string | null>(null);
  const [assignModalMode, setAssignModalMode] = useState<'assign' | 'rotate'>('assign');
  const [invSubTab, setInvSubTab] = useState<'all' | 'stocked' | 'assigned'>('all');
  const [invSearchQuery, setInvSearchQuery] = useState<string>('');
  const [invCompanyFilter, setInvCompanyFilter] = useState<string>('all');
  const [invEntityFilter, setInvEntityFilter] = useState<string>('all');

  const allAssignableUsers = useMemo(
    () => [...users, ...factoryUsers, ...externalUsers, ...fieldUsers, ...nonHqUsers],
    [users, factoryUsers, externalUsers, fieldUsers, nonHqUsers]
  );

  const handleAttendanceViewModeChange = (mode: 'summary' | 'individual', userId?: string) => {
    if (mode === 'individual') {
      const targetUserId = userId || attendanceSelectedUserIdRef.current || currentUser!.id;
      navigateToAttendanceIndividual(targetUserId);
    } else {
      navigateToAttendanceSummary();
    }
  };

  const handleAttendanceSelectedUserIdChange = (userId: string) => {
    setAttendanceSelectedUserId(userId);
    if (attendanceViewMode === 'individual') {
      const path = tabToPath(activeTab, undefined, 'individual', userId);
      window.history.replaceState({}, '', path);
    }
  };

  const syncUrl = useCallback(
    (
      tab: ActiveTab,
      ticketId?: string | null,
      attendanceView?: 'summary' | 'individual',
      attendanceUserId?: string
    ) => {
      const path = tabToPath(tab, ticketId, attendanceView, attendanceUserId);
      window.history.replaceState({}, '', path);
    },
    []
  );

  interface RouteState {
    tab: ActiveTab;
    ticketId?: string | null;
    attendanceView?: 'summary' | 'individual';
    attendanceUserId?: string;
  }

  const navigateToTab = ({ tab, ticketId, attendanceView, attendanceUserId }: RouteState): void => {
    const path = tabToPath(tab, ticketId, attendanceView, attendanceUserId);
    window.history.pushState({}, '', path);
    setActiveTab(tab);
    setSelectedTicketId(tab === 'tickets' ? ticketId || null : null);
    setSelectedAdminTicketId(tab === 'admin_tickets' ? ticketId || null : null);
    setSelectedAssetId(null);
    if (tab === 'attendance' || tab === 'factory_attendance') {
      setAttendanceViewMode(attendanceView || 'summary');
      setAttendanceSelectedUserId(attendanceUserId);
    }
  };

  const navigateToTicket = (tab: ActiveTab, ticketId: string) => {
    const path = tabToPath(tab, ticketId);
    window.history.pushState({}, '', path);
    setActiveTab(tab);
    setSelectedAssetId(null);
    if (tab === 'tickets') setSelectedTicketId(ticketId);
    if (tab === 'admin_tickets') setSelectedAdminTicketId(ticketId);
    if (tab === 'hse_tickets') setSelectedHSETicketId(ticketId);
  };

  const navigateToAsset = (assetId: string) => {
    const path = tabToPath('inventory', null, undefined, undefined, assetId);
    window.history.pushState({}, '', path);
    setActiveTab('inventory');
    setSelectedTicketId(null);
    setSelectedAdminTicketId(null);
    setSelectedHSETicketId(null);
    setSelectedAssetId(assetId);
  };

  const navigateBackToList = () => {
    const path = tabToPath(activeTab);
    window.history.pushState({}, '', path);
    setSelectedTicketId(null);
    setSelectedAdminTicketId(null);
    setSelectedHSETicketId(null);
    setSelectedAssetId(null);
    if (activeTab === 'attendance' || activeTab === 'factory_attendance') {
      setAttendanceViewMode('summary');
      setAttendanceSelectedUserId(undefined);
    }
  };

  const enforceAccessControl = useCallback(() => {
    if (!currentUser) return;
    const { tab } = pathToTab(window.location.pathname);
    if (
      !canUserAccessTab(
        tab,
        currentUser.role,
        currentUser.department ?? undefined,
        cvGeneratorAllowed,
        docGeneratorAllowed
      )
    ) {
      const fallback = getSafeFallbackTab(currentUser.role);
      syncUrl(fallback);
      setActiveTab(fallback);
      setSelectedTicketId(null);
      setSelectedAdminTicketId(null);
      setSelectedAssetId(null);
      setAttendanceViewMode('summary');
      setAttendanceSelectedUserId(undefined);
    }
  }, [currentUser, syncUrl, cvGeneratorAllowed, docGeneratorAllowed]);

  // Refetch inventory when the inventory tab is activated
  const fetchInventory = useCallback(async () => {
    if (!token) return;
    try {
      const inventoryRes = await fetch('/api/inventory', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (inventoryRes.ok) {
        const inventoryData = await inventoryRes.json();
        setInventory(inventoryData);
      } else {
        console.error('Failed to fetch inventory:', inventoryRes.status);
      }
    } catch (err) {
      console.error('Error fetching inventory:', err);
    }
  }, [token]);

  useEffect(() => {
    if (currentUser && !loading) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      enforceAccessControl();
    }
  }, [currentUser, loading, enforceAccessControl]);

  // Refetch inventory when the inventory tab is activated
  useEffect(() => {
    if (activeTab === 'inventory' && token) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      fetchInventory();
    }
  }, [activeTab, token, fetchInventory]);

  const navigateToAttendanceIndividual = (userId: string) => {
    const path = tabToPath(activeTab, undefined, 'individual', userId);
    window.history.pushState({}, '', path);
    setAttendanceViewMode('individual');
    setAttendanceSelectedUserId(userId);
  };

  const navigateToAttendanceSummary = () => {
    const path = tabToPath(activeTab);
    window.history.pushState({}, '', path);
    setAttendanceViewMode('summary');
    setAttendanceSelectedUserId(undefined);
  };

  // Sync URL with active tab for browser navigation
  useEffect(() => {
    const handlePopState = () => {
      const { tab, ticketId, assetId, attendanceUserId, attendanceView } = pathToTab(window.location.pathname);
      if (
        !currentUser ||
        canUserAccessTab(
          tab,
          currentUser.role,
          currentUser.department ?? undefined,
          cvGeneratorAllowed,
          docGeneratorAllowed
        )
      ) {
        setActiveTab(tab);
        setSelectedTicketId(tab === 'tickets' ? ticketId : null);
        setSelectedAdminTicketId(tab === 'admin_tickets' ? ticketId : null);
        setSelectedAssetId(tab === 'inventory' ? assetId : null);
        if (tab === 'attendance' || tab === 'factory_attendance') {
          setAttendanceViewMode(attendanceView || 'summary');
          setAttendanceSelectedUserId(attendanceUserId);
        }
      } else {
        const fallback = getSafeFallbackTab(currentUser!.role);
        const path = tabToPath(fallback);
        window.history.replaceState({}, '', path);
        setActiveTab(fallback);
        setSelectedTicketId(null);
        setSelectedAdminTicketId(null);
        setSelectedAssetId(null);
        setAttendanceViewMode('summary');
        setAttendanceSelectedUserId(undefined);
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [currentUser, cvGeneratorAllowed, docGeneratorAllowed]);

  useEffect(() => {
    const fetchSessionAndData = async () => {
      if (!token) {
        setNotices([]);
        setCurrentUser(null);
        setTickets([]);
        setUsers([]);
        setFactoryUsers([]);
        setAdminTickets([]);
        setLoading(false);
        return;
      }

      try {
        const authRes = await fetch('/api/auth/me', {
          headers: { Authorization: `Bearer ${token}` },
        });

        if (!authRes.ok) {
          throw new Error('Session expired');
        }

        const authData = await authRes.json();
        const user: AppUser = authData.user;
        setCurrentUser(user);

        try {
          const cvRes = await fetch('/api/screen-overrides/cv_generator/check', {
            headers: { Authorization: `Bearer ${token}` },
          });
          if (cvRes.ok) {
            const cvData = await cvRes.json();
            setCvGeneratorAllowed(!!cvData.hasAccess);
          }
        } catch (cvErr) {
          console.error('Failed to check CV generator access:', cvErr);
        }

        try {
          const docRes = await fetch('/api/screen-overrides/document_generator/check', {
            headers: { Authorization: `Bearer ${token}` },
          });
          if (docRes.ok) {
            const docData = await docRes.json();
            setDocGeneratorAllowed(!!docData.hasAccess);
          }
        } catch (docErr) {
          console.error('Failed to check Document generator access:', docErr);
        }

        if (user.needsPasswordReset === 1) {
          setLoading(false);
          return;
        }

        if (user.role.includes('factory')) {
          navigateToTab({ tab: 'factory_attendance' });
        }

        // Fetch Notices
        const noticesRes = await fetch('/api/notices', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (noticesRes.ok) {
          const noticesData = await noticesRes.json();
          setNotices(noticesData);
        }

        // Fetch tickets
        const ticketsRes = await fetch('/api/tickets', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (ticketsRes.ok) {
          const ticketsData = await ticketsRes.json();
          setTickets(ticketsData);
        }

        // Fetch admin tickets
        const adminTicketsRes = await fetch('/api/admin-tickets', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (adminTicketsRes.ok) {
          const adminTicketsData = await adminTicketsRes.json();
          setAdminTickets(adminTicketsData);
        }

        // Fetch HSE tickets
        const hseTicketsRes = await fetch('/api/hse-tickets', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (hseTicketsRes.ok) {
          const hseTicketsData = await hseTicketsRes.json();
          setHseTickets(hseTicketsData);
        }

        // Fetch users
        const usersRes = await fetch('/api/users', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (usersRes.ok) {
          const usersData = await usersRes.json();
          setUsers(usersData);
        }

        const factoryUsersRes = await fetch('/api/factory/users', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (factoryUsersRes.ok) {
          const factoryUsersData = await factoryUsersRes.json();
          setFactoryUsers(factoryUsersData);
        }

        // Fetch external users
        const externalUsersRes = await fetch('/api/external/users', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (externalUsersRes.ok) {
          const externalUsersData = await externalUsersRes.json();
          setExternalUsers(externalUsersData);
        }

        // Fetch field users
        const fieldUsersRes = await fetch('/api/field/users', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (fieldUsersRes.ok) {
          const fieldUsersData = await fieldUsersRes.json();
          setFieldUsers(fieldUsersData);
        }

        // Fetch non hq users
        const nonHqUsersRes = await fetch('/api/non-hq/users', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (nonHqUsersRes.ok) {
          const nonHqUsersData = await nonHqUsersRes.json();
          setNonHqUsers(nonHqUsersData);
        }

        // Fetch inventory
        await fetchInventory();

        // Fetch inventory
        await fetchInventory();
      } catch (err) {
        console.error('Session verification failed:', err);
        if (err instanceof Error && err.message === 'Session expired') {
          localStorage.removeItem('harisco_token');
          setToken(null);
          setCurrentUser(null);
        }
      } finally {
        setLoading(false);
      }
    };

    fetchSessionAndData();
  }, [token]);

  // SSE-based real-time updates for tickets
  useEffect(() => {
    if (!token) return;

    const eventSource = new EventSource(`/api/tickets/stream?token=${token}`);

    eventSource.onopen = () => {
      console.log('[SSE] Ticket stream connected');
    };

    eventSource.onerror = (err) => {
      console.error('[SSE] Ticket stream error:', err);
    };

    eventSource.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        if (msg.type !== 'ticket_update') return;

        setTickets((prev) => {
          switch (msg.action) {
            case 'created':
              return [msg.data, ...prev];
            case 'status_changed':
            case 'updated': {
              const idx = prev.findIndex((t) => t.id === msg.data.id);
              if (idx === -1) return prev;
              const updated = [...prev];
              updated[idx] = { ...updated[idx], ...msg.data };
              return updated;
            }
            case 'commented': {
              const idx = prev.findIndex((t) => t.id === msg.data.ticketId);
              if (idx === -1) return prev;
              const updated = [...prev];
              updated[idx] = {
                ...updated[idx],
                comments: [...updated[idx].comments, msg.data.comment],
              };
              return updated;
            }
            case 'deleted':
              return prev.filter((t) => t.id !== msg.data.ticketId);
            default:
              return prev;
          }
        });
      } catch {
        // ignore malformed messages
      }
    };

    return () => eventSource.close();
  }, [token]);

  // SSE-based real-time updates for admin tickets
  useEffect(() => {
    if (!token) return;

    const eventSource = new EventSource(`/api/admin-tickets/stream?token=${token}`);

    eventSource.onopen = () => {
      console.log('[SSE] Admin ticket stream connected');
    };

    eventSource.onerror = (err) => {
      console.error('[SSE] Admin ticket stream error:', err);
    };

    eventSource.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        if (msg.type !== 'admin_ticket_update') return;

        setAdminTickets((prev) => {
          switch (msg.action) {
            case 'created':
              return [msg.data, ...prev];
            case 'status_changed':
            case 'updated': {
              const idx = prev.findIndex((t) => t.id === (msg.data.id || msg.data.ticketId));
              if (idx === -1) return prev;
              const updated = [...prev];
              updated[idx] = { ...updated[idx], ...msg.data };
              return updated;
            }
            case 'commented': {
              const idx = prev.findIndex((t) => t.id === msg.data.ticketId);
              if (idx === -1) return prev;
              const updated = [...prev];
              updated[idx] = {
                ...updated[idx],
                comments: [...updated[idx].comments, msg.data.comment],
                updatedAt: msg.data.comment.createdAt,
              };
              return updated;
            }
            case 'deleted':
              return prev.filter((t) => t.id !== msg.data.ticketId);
            default:
              return prev;
          }
        });
      } catch {
        // ignore malformed messages
      }
    };

    return () => eventSource.close();
  }, [token]);

  // SSE-based real-time updates for HSE tickets
  useEffect(() => {
    if (!token) return;

    const eventSource = new EventSource(`/api/hse-tickets/stream?token=${token}`);

    eventSource.onopen = () => {
      console.log('[SSE] HSE ticket stream connected');
    };

    eventSource.onerror = (err) => {
      console.error('[SSE] HSE ticket stream error:', err);
    };

    eventSource.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        if (msg.type !== 'hse_ticket_update') return;

        setHseTickets((prev) => {
          switch (msg.action) {
            case 'created':
              return [msg.data, ...prev];
            case 'status_changed':
            case 'updated': {
              const idx = prev.findIndex((t) => t.id === msg.data.id);
              if (idx === -1) return prev;
              const updated = [...prev];
              updated[idx] = { ...updated[idx], ...msg.data };
              return updated;
            }
            case 'commented': {
              const idx = prev.findIndex((t) => t.id === msg.data.ticketId);
              if (idx === -1) return prev;
              const updated = [...prev];
              updated[idx] = {
                ...updated[idx],
                comments: [...updated[idx].comments, msg.data.comment],
                updatedAt: msg.data.comment.createdAt,
              };
              return updated;
            }
            case 'deleted':
              return prev.filter((t) => t.id !== msg.data.ticketId);
            default:
              return prev;
          }
        });
      } catch {
        // ignore malformed messages
      }
    };

    return () => eventSource.close();
  }, [token]);

  // Synchronize document title for SEO
  useEffect(() => {
    if (selectedAdminTicketId) {
      const ticket = adminTickets.find((t) => t.id === selectedAdminTicketId);
      if (ticket) {
        document.title = `${ticket.id} | ${APP_TITLE}`;
        return;
      }
    }

    if (selectedHSETicketId) {
      const ticket = hseTickets.find((t) => t.id === selectedHSETicketId);
      if (ticket) {
        document.title = `${ticket.id} | ${APP_TITLE}`;
        return;
      }
    }

    if (selectedTicketId) {
      const ticket = tickets.find((t) => t.id === selectedTicketId);
      if (ticket) {
        document.title = `${ticket.id} | ${APP_TITLE}`;
        return;
      }
    }

    if (selectedAssetId) {
      const asset = inventory.find((a) => a.id === selectedAssetId);
      if (asset) {
        document.title = `${asset.device_id} | ${APP_TITLE}`;
        return;
      }
    }

    const tabName = activeTab
      .split('_')
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ');
    const adjustedTabName = activeTab === 'noticeboard' ? 'Dashboard' : tabName;
    document.title = `${adjustedTabName} | ${APP_TITLE}`;
}, [activeTab, selectedTicketId, selectedAdminTicketId, selectedHSETicketId, selectedAssetId, tickets, adminTickets, hseTickets, inventory]);

// Find active ticket if viewing details
// Find active ticket or asset if viewing details
const currentTicket = selectedTicketId ? tickets.find((t) => t.id === selectedTicketId) || null : null;
const currentAsset = selectedAssetId ? inventory.find((a) => a.id === selectedAssetId) || null : null;

const buildFallbackTimeline = useCallback(
  (asset: Inventory): AssetTimelineNode[] => {
    const nodes: AssetTimelineNode[] = [
      {
        id: `atl-stock-${asset.id}`,
        asset_id: asset.id,
        node_type: 'Stock',
        title: 'Registered in Stock',
        performed_by_id: 'system',
        performed_by_name: 'IT Inventory',
        created_at: asset.created_at,
        images: [],
      },
    ];

    if (asset.status === 'Assigned' || asset.assignment_scope === 'entity') {
      nodes.push({
        id: `atl-assign-${asset.id}`,
        asset_id: asset.id,
        node_type: 'Assign',
        title:
          asset.assignment_scope === 'entity'
            ? `Assigned to ${asset.location || 'Entity Pool'}`
            : `Assigned to ${asset.assigned_user_name || 'User'}`,
        to_user_id: asset.assigned_user_id,
        to_user_name: asset.assigned_user_name,
        to_entity: asset.entity,
        to_location: asset.location,
        assignment_scope: asset.assignment_scope,
        performed_by_id: 'system',
        performed_by_name: 'IT Inventory',
        created_at: asset.updated_at || asset.created_at,
        images: [],
      });
    }

    const resolvedAssetTickets = tickets.filter(
      (t) => t.assetId === asset.id && (t.status === 'resolved' || t.status === 'closed')
    );
    for (const t of resolvedAssetTickets) {
      nodes.push({
        id: `atl-tck-${t.id}`,
        asset_id: asset.id,
        node_type: 'Repair/Maintenance',
        title: `Repair/Maintenance — ${t.id}`,
        notes: t.closureReason || t.description,
        ticket_id: t.id,
        ticket_category: t.type,
        performed_by_id: t.assigneeId || 'it',
        performed_by_name: t.assigneeName || 'IT Support',
        created_at: t.updatedAt,
        images: [],
      });
    }

    return nodes.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  },
  [tickets]
);

// Fetch asset timeline when viewing AssetDetails
useEffect(() => {
  if (!selectedAssetId || !token) return;
  const asset = inventory.find((a) => a.id === selectedAssetId);
  if (!asset) return;

  let cancelled = false;
  const loadTimeline = async () => {
    setAssetTimelineLoading(true);
    try {
      const res = await fetch(`/api/inventory/${selectedAssetId}/timeline`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        if (!cancelled && Array.isArray(data.nodes || data)) {
          setAssetTimelines((prev) => ({
            ...prev,
            [selectedAssetId]: data.nodes || data,
          }));
          return;
        }
      }
    } catch {
      // Backend endpoint may not be implemented yet; fall back cleanly below
    } finally {
      if (!cancelled) setAssetTimelineLoading(false);
    }

    if (!cancelled) {
      setAssetTimelines((prev) => {
        if (prev[selectedAssetId] && prev[selectedAssetId].length > 0) return prev;
        return {
          ...prev,
          [selectedAssetId]: buildFallbackTimeline(asset),
        };
      });
    }
  };

  loadTimeline();
  return () => {
    cancelled = true;
  };
}, [selectedAssetId, token, inventory, buildFallbackTimeline]);

const currentAdminTicket = selectedAdminTicketId
  ? adminTickets.find((t) => t.id === selectedAdminTicketId) || null
  : null;

const currentHSETicket = selectedHSETicketId ? hseTickets.find((t) => t.id === selectedHSETicketId) || null : null;

// Filter IT users for assignees dropdown
const itUsers = users.filter((u) => u.role === 'it' && u.is_active !== 0);

// Filter HSE users for assignees dropdown
const hseUsers = users.filter((u) => u.department === 'HSE' && u.is_active !== 0);

const handleLoginSuccess = (newToken: string, user: AppUser) => {
  localStorage.setItem('harisco_token', newToken);
  setToken(newToken);
  setCurrentUser(user);
  navigateToTab({ tab: 'noticeboard' });
};

const handlePasswordResetSuccess = (newToken: string, updatedUser: AppUser) => {
  localStorage.setItem('harisco_token', newToken);
  setToken(newToken);
  setCurrentUser(updatedUser);
  navigateToTab({ tab: 'noticeboard' });
};

// Handle Logout
const handleLogout = () => {
  localStorage.removeItem('harisco_token');
  setToken(null);
  setCurrentUser(null);
  setTickets([]);
  setUsers([]);
  setFactoryUsers([]);
  setExternalUsers([]);
  setFieldUsers([]);
  setNonHqUsers([]);
  setAdminTickets([]);
  setSelectedTicketId(null);
  setSelectedAdminTicketId(null);
  navigateToTab({ tab: 'noticeboard' });
};

// Noticeboard-releveant API calls

const fetchNotices = async () => {
  if (!token || !currentUser) return;
  try {
    const response = await fetch('/api/notices', {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });
    if (!response.ok) throw new Error('Failed to fetch notices');
    const data = await response.json();
    setNotices(data);
  } catch (error) {
    console.error('Notice fetch error:', error);
  }
};

// Create a notice
const handleCreateNotice = async (noticeData: Omit<Notice, 'id' | 'createdAt' | 'authorName' | 'authorRole'>) => {
  if (!token || !currentUser) return;

  const payload = {
    ...noticeData,
    authorName: currentUser.name,
    authorRole: currentUser.role,
    createdAt: new Date().toISOString(),
  };

  try {
    const response = await fetch('/api/notices', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });

    if (response.ok) {
      fetchNotices();
      setIsCreateNoticeOpen(false);
    }
  } catch (error) {
    console.error('Failed to post notice:', error);
  }
};

// Update a notice
const handleEditNotice = async (
  noticeId: string,
  noticeData: Omit<Notice, 'id' | 'createdAt' | 'authorName' | 'authorRole'>
) => {
  if (!token || !currentUser) return;
  const payload = {
    ...noticeData,
    authorName: currentUser.name,
    authorRole: currentUser.role,
    createdAt: new Date().toISOString(),
  };

  try {
    const response = await fetch(`/api/notices/${noticeId}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });

    if (response.ok) {
      fetchNotices(); // <-- ADD THIS LINE HERE to refresh the notice list instantly
      setSelectedNoticeId(null);
    }
  } catch (error) {
    console.error('Failed to update notice:', error);
  }
};

// Ticket-relevant API calls

// Handle status updates
const handleUpdateStatus = async (
  ticketId: string,
  status: TicketStatus,
  actionMessage: string,
  quotation?: number
    quotation?: number,
  options?: TicketStatusUpdateOptions
) => {
  if (!token || !currentUser) return;

  const confirmMessage = ['Update ticket ', ticketId, ' status to ', STATUS_LABELS[status], '?'].join('');

  if (!window.confirm(confirmMessage)) {
    return;
    const isClosureModalConfirmed =
      status === 'resolved' || status === 'rejected' || status === 'no_action_needed';
    if (!isClosureModalConfirmed) {
      const confirmMessage = ['Update ticket ', ticketId, ' status to ', STATUS_LABELS[status], '?'].join('');
      if (!window.confirm(confirmMessage)) {
        return;
      }
    }

    try {
      const res = await fetch(`/api/tickets/${ticketId}/status`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ status, actionMessage, quotation }),
        body: JSON.stringify({
          status,
          actionMessage,
          quotation,
          addToAssetTimeline: options?.addToAssetTimeline,
          assetId: options?.assetId,
          closureReason: options?.closureReason,
        }),
      });

      if (!res.ok) throw new Error('Failed to update status');
      const result = await res.json();

      // Add a system comment in the activity thread locally
      const newComment = {
        id: `c-sys-${Date.now()}`,
        authorId: 'system',
        authorName: 'System Log',
        authorRole: 'it' as UserRole,
        avatar: 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?auto=format&fit=crop&w=100&h=100&q=80',
        content: `Workflow updated to status: ${STATUS_LABELS[status]}.${quotation !== undefined ? ` Quotation added: Rs ${quotation}` : ''}`,
        createdAt: new Date().toISOString(),
      };

      const targetTicket = tickets.find((t) => t.id === ticketId);

      setTickets((prevTickets) =>
        prevTickets.map((t) => {
          if (t.id !== ticketId) return t;
          return {
            ...t,
            status: result.status,
            updatedAt: result.updatedAt,
            quotation: result.quotation !== undefined ? result.quotation : t.quotation,
            assetId: options?.assetId !== undefined ? options.assetId : t.assetId,
            assetDeviceId: options?.assetDeviceId !== undefined ? options.assetDeviceId : t.assetDeviceId,
            closureReason: options?.closureReason !== undefined ? options.closureReason : t.closureReason,
            comments: [...t.comments, newComment],
            activityLogs: [...t.activityLogs, result.newLog],
          };
        })
      );

      // Optimistically append Repair/Maintenance node on the frontend asset timeline when resolved with asset linkage
      if (status === 'resolved' && options?.addToAssetTimeline && options.assetId && targetTicket) {
        const assetId = options.assetId;
        const repairNode: AssetTimelineNode = {
          id: `atl-repair-${Date.now()}`,
          asset_id: assetId,
          node_type: 'Repair/Maintenance',
          title: `Repair/Maintenance — ${ticketId}`,
          notes: options.closureReason || actionMessage,
          ticket_id: ticketId,
          ticket_category: targetTicket.type,
          performed_by_id: currentUser.id,
          performed_by_name: currentUser.name,
          created_at: result.updatedAt || new Date().toISOString(),
          images: [],
        };
        setAssetTimelines((prev) => {
          const base =
            prev[assetId] ||
            (inventory.find((a) => a.id === assetId)
              ? buildFallbackTimeline(inventory.find((a) => a.id === assetId)!)
              : []);
          return {
            ...prev,
            [assetId]: [repairNode, ...base],
          };
        });
      }
    } catch (err) {
      console.error(err);
      alert('Error updating status. Please try again.');
    }
  };

  // Handle ticket assignment
  const handleAssignTicket = async (ticketId: string, assigneeId: string, assigneeName: string) => {
    if (!token || !currentUser) return;
    try {
      const res = await fetch(`/api/tickets/${ticketId}/assign`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ assigneeId, assigneeName }),
      });

      if (!res.ok) throw new Error('Failed to assign ticket');
      const result = await res.json();

      setTickets((prevTickets) =>
        prevTickets.map((t) => {
          if (t.id !== ticketId) return t;
          return {
            ...t,
            assigneeId: result.assigneeId,
            assigneeName: result.assigneeName,
            status: result.status,
            updatedAt: result.updatedAt,
            activityLogs: [...t.activityLogs, result.newLog],
          };
        })
      );
    } catch (err) {
      console.error(err);
      alert('Error assigning ticket. Please try again.');
    }
  };

  // Handle edit ticket
  const handleEditTicket = async (
    ticketId: string,
    data: { description: string; type: TicketType; justification: string }
    data: {
      description: string;
      type: TicketType;
      justification: string;
      taggedUserIds?: string[];
      taggedUsers?: TaggedUserRef[];
      assetId?: string | null;
      assetDeviceId?: string | null;
    }
  ) => {
    if (!token || !currentUser) return;
    try {
      const res = await fetch(`/api/tickets/${ticketId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(data),
        body: JSON.stringify({
          description: data.description,
          type: data.type,
          justification: data.justification,
          taggedUserIds: data.taggedUserIds,
          assetId: data.assetId,
        }),
      });

      if (!res.ok) throw new Error('Failed to edit ticket');
      const result = await res.json();

      setTickets((prevTickets) =>
        prevTickets.map((t) => {
          if (t.id !== ticketId) return t;
          return {
            ...t,
            description: data.description,
            type: data.type,
            justification: data.justification,
            taggedUsers: data.taggedUsers ?? t.taggedUsers,
            assetId: data.assetId !== undefined ? data.assetId : t.assetId,
            assetDeviceId: data.assetDeviceId !== undefined ? data.assetDeviceId : t.assetDeviceId,
            updatedAt: result.updatedAt,
            activityLogs: [...t.activityLogs, result.newLog],
          };
        })
      );
    } catch (err) {
      console.error(err);
      alert('Error editing ticket. Please try again.');
    }
  };

  // Handle delete ticket
  const handleDeleteTicket = async (ticketId: string) => {
    if (!token || !currentUser) return;
    try {
      const res = await fetch(`/api/tickets/${ticketId}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (!res.ok) throw new Error('Failed to delete ticket');

      setTickets((prevTickets) => prevTickets.filter((t) => t.id !== ticketId));
      navigateBackToList();
    } catch (err) {
      console.error(err);
      alert('Error deleting ticket. Please try again.');
    }
  };

  // Handle adding comments
  const handleAddComment = async (ticketId: string, content: string) => {
    if (!token || !currentUser) return;
    try {
      const res = await fetch(`/api/tickets/${ticketId}/comments`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ content }),
      });

      if (!res.ok) throw new Error('Failed to add comment');
      const newComment = await res.json();

      const newLog = {
        id: `log-${Date.now()}`,
        action: 'Comment added',
        timestamp: new Date().toISOString(),
        performedByName: currentUser.name,
        performedByRole: currentUser.role,
      };

      setTickets((prevTickets) =>
        prevTickets.map((t) => {
          if (t.id !== ticketId) return t;
          return {
            ...t,
            comments: [...t.comments, newComment],
            updatedAt: newComment.createdAt,
            activityLogs: [...t.activityLogs, newLog],
          };
        })
      );
    } catch (err) {
      console.error(err);
      alert('Error posting comment. Please try again.');
    }
  };

  const handleCreateTicket = async (data: { description: string; justification: string; type: TicketType }) => {
    const handleCreateTicket = async (data: {
      description: string;
      justification: string;
      type: TicketType;
      taggedUserIds?: string[];
      taggedUsers?: TaggedUserRef[];
      assetId?: string | null;
      assetDeviceId?: string | null;
    }) => {
      if (!token || !currentUser) return;
      try {
        const res = await fetch('/api/tickets', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(data),
          body: JSON.stringify({
            description: data.description,
            justification: data.justification,
            type: data.type,
            taggedUserIds: data.taggedUserIds,
            assetId: data.assetId,
          }),
        });

        if (!res.ok) throw new Error('Failed to raise ticket');
        const newTicket = await res.json();

        setTickets((prevTickets) => [newTicket, ...prevTickets]);
        navigateToTicket('tickets', newTicket.id);
        const hydratedTicket: Ticket = {
          ...newTicket,
          taggedUsers: newTicket.taggedUsers ?? data.taggedUsers,
          assetId: newTicket.assetId ?? data.assetId ?? null,
          assetDeviceId: newTicket.assetDeviceId ?? data.assetDeviceId ?? null,
        };

        setTickets((prevTickets) => [hydratedTicket, ...prevTickets]);
        navigateToTicket('tickets', hydratedTicket.id);
        setIsCreateModalOpen(false);
      } catch (err) {
        console.error(err);
        alert('Error raising issue ticket. Please try again.');
      }
    };

    // Admin Ticket handlers

    const handleUpdateAdminTicketStatus = async (
      ticketId: string,
      status: AdminTicketStatus,
      actionMessage: string,
      executiveId?: string,
      executiveName?: string
    ) => {
      if (!token || !currentUser) return;

      const confirmMessage = ['Update ticket ', ticketId, ' status to ', ADMIN_TICKET_STATUS_LABELS[status], '?'].join(
        ''
      );

      if (!window.confirm(confirmMessage)) {
        return;
      }
      try {
        const res = await fetch(`/api/admin-tickets/${ticketId}/status`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            status,
            actionMessage,
            executiveId,
            executiveName,
          }),
        });

        if (!res.ok) throw new Error('Failed to update admin ticket status');
        const result = await res.json();

        setAdminTickets((prev) =>
          prev.map((t) => {
            if (t.id !== ticketId) return t;
            return {
              ...t,
              status: result.status,
              previousStatus: result.previousStatus,
              updatedAt: result.updatedAt,
              executiveId: result.executiveId || t.executiveId,
              executiveName: result.executiveName || t.executiveName,
              activityLogs: [...t.activityLogs, result.newLog],
            };
          })
        );
      } catch (err) {
        console.error(err);
        alert('Error updating admin ticket status. Please try again.');
      }
    };

    const handleRevertAdminTicketStatus = async (ticketId: string) => {
      if (!token || !currentUser) return;

      const ticket = adminTickets.find((t) => t.id === ticketId);
      if (!ticket || ticket.status === 'awaiting_admin_manager') return;

      const revertTarget = ticket.previousStatus
        ? ADMIN_TICKET_STATUS_LABELS[ticket.previousStatus as AdminTicketStatus]
        : 'Open';

      const confirmMessage = ['Revert ticket ', ticketId, ' status back to ', revertTarget, '?'].join('');

      if (!window.confirm(confirmMessage)) return;

      try {
        const res = await fetch(`/api/admin-tickets/${ticketId}/revert-status`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
        });

        if (!res.ok) {
          const errorData = await res.json();
          throw new Error(errorData.error || 'Failed to revert admin ticket status');
        }
        const result = await res.json();

        setAdminTickets((prev) =>
          prev.map((t) => {
            if (t.id !== ticketId) return t;
            return {
              ...t,
              status: result.status,
              previousStatus: result.previousStatus,
              updatedAt: result.updatedAt,
              activityLogs: [...t.activityLogs, result.newLog],
            };
          })
        );
      } catch (err) {
        console.error(err);
        alert(err instanceof Error ? err.message : 'Error reverting admin ticket status. Please try again.');
      }
    };

    const handleAddAdminComment = async (ticketId: string, content: string) => {
      if (!token || !currentUser) return;
      try {
        const res = await fetch(`/api/admin-tickets/${ticketId}/comments`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ content }),
        });

        if (!res.ok) throw new Error('Failed to add comment');
        const newComment = await res.json();

        const newLog = {
          id: `log-${Date.now()}`,
          action: 'Comment added',
          timestamp: new Date().toISOString(),
          performedByName: currentUser.name,
          performedByRole: currentUser.role,
        };

        setAdminTickets((prev) =>
          prev.map((t) => {
            if (t.id !== ticketId) return t;
            return {
              ...t,
              comments: [...t.comments, newComment],
              updatedAt: newComment.createdAt,
              activityLogs: [...t.activityLogs, newLog],
            };
          })
        );
      } catch (err) {
        console.error(err);
        alert('Error posting comment. Please try again.');
      }
    };

    const handleCreateAdminTicket = async (data: { description: string; category: AdminTicketCategory }) => {
      if (!token || !currentUser) return;
      try {
        const res = await fetch('/api/admin-tickets', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(data),
        });

        if (!res.ok) throw new Error('Failed to raise admin ticket');
        const newTicket = await res.json();

        setAdminTickets((prev) => [newTicket, ...prev]);
        navigateToTicket('admin_tickets', newTicket.id);
        setIsCreateAdminModalOpen(false);
      } catch (err) {
        console.error(err);
        alert('Error raising admin ticket. Please try again.');
      }
    };

    const handleEditAdminTicket = async (
      ticketId: string,
      data: { description: string; category: AdminTicketCategory }
    ) => {
      if (!token || !currentUser) return;
      try {
        const res = await fetch(`/api/admin-tickets/${ticketId}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(data),
        });

        if (!res.ok) throw new Error('Failed to edit admin ticket');
        const result = await res.json();

        setAdminTickets((prev) =>
          prev.map((t) => {
            if (t.id !== ticketId) return t;
            return {
              ...t,
              description: data.description,
              category: data.category,
              updatedAt: result.updatedAt,
              activityLogs: [...t.activityLogs, result.newLog],
            };
          })
        );
      } catch (err) {
        console.error(err);
        alert('Error editing admin ticket. Please try again.');
      }
    };

    const handleDeleteAdminTicket = async (ticketId: string) => {
      if (!token || !currentUser) return;
      try {
        const res = await fetch(`/api/admin-tickets/${ticketId}`, {
          method: 'DELETE',
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });

        if (!res.ok) throw new Error('Failed to delete admin ticket');

        setAdminTickets((prev) => prev.filter((t) => t.id !== ticketId));
        navigateBackToList();
      } catch (err) {
        console.error(err);
        alert('Error deleting admin ticket. Please try again.');
      }
    };

    // HSE Ticket handlers

    const handleCreateHSETicket = async (data: {
      description: string;
      category: HSECategory;
      justification?: string;
    }) => {
      if (!token || !currentUser) return;
      try {
        const res = await fetch('/api/hse-tickets', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(data),
        });

        if (!res.ok) throw new Error('Failed to raise HSE ticket');
        const newTicket = await res.json();

        setHseTickets((prev) => [newTicket, ...prev]);
        navigateToTicket('hse_tickets', newTicket.id);
        setIsCreateHSEModalOpen(false);
      } catch (err) {
        console.error(err);
        alert('Error raising HSE ticket. Please try again.');
      }
    };

    const handleUpdateHSEStatus = async (
      ticketId: string,
      status: HSEStatus,
      actionMessage: string,
      executiveId?: string,
      executiveName?: string
    ) => {
      if (!token || !currentUser) return;

      const confirmMessage = [
        'Update HSE ticket ',
        ticketId,
        ' status to ',
        HSE_STATUS_LABELS[status] || status,
        '?',
      ].join('');

      if (!window.confirm(confirmMessage)) {
        return;
      }
      try {
        const res = await fetch(`/api/hse-tickets/${ticketId}/status`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ status, actionMessage, executiveId, executiveName }),
        });

        if (!res.ok) throw new Error('Failed to update HSE ticket status');
        const result = await res.json();

        const newComment = {
          id: `c-sys-${Date.now()}`,
          ticketId,
          authorId: 'system',
          authorName: 'System Log',
          authorRole: 'it' as UserRole,
          avatar: 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?auto=format&fit=crop&w=100&h=100&q=80',
          content: `Workflow updated to status: ${HSE_STATUS_LABELS[status] || status}.`,
          createdAt: new Date().toISOString(),
        };

        setHseTickets((prevTickets) =>
          prevTickets.map((t) => {
            if (t.id !== ticketId) return t;
            return {
              ...t,
              status: result.status,
              updatedAt: result.updatedAt,
              executiveId: result.executiveId || t.executiveId,
              executiveName: result.executiveName || t.executiveName,
              previousStatus: result.previousStatus ?? t.previousStatus,
              comments: [...t.comments, newComment],
              activityLogs: [...t.activityLogs, result.newLog],
            };
          })
        );
      } catch (err) {
        console.error(err);
        alert('Error updating HSE ticket status. Please try again.');
      }
    };

    const handleAssignHSETicket = async (ticketId: string, assigneeId: string, assigneeName: string) => {
      if (!token || !currentUser) return;
      try {
        const res = await fetch(`/api/hse-tickets/${ticketId}/assign`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ assigneeId, assigneeName }),
        });

        if (!res.ok) throw new Error('Failed to assign HSE ticket');
        const result = await res.json();

        setHseTickets((prevTickets) =>
          prevTickets.map((t) => {
            if (t.id !== ticketId) return t;
            return {
              ...t,
              assigneeId: result.assigneeId,
              assigneeName: result.assigneeName,
              status: result.status,
              updatedAt: result.updatedAt,
              activityLogs: [...t.activityLogs, result.newLog],
            };
          })
        );
      } catch (err) {
        console.error(err);
        alert('Error assigning HSE ticket. Please try again.');
      }
    };

    const handleAddHSEComment = async (ticketId: string, content: string) => {
      if (!token || !currentUser) return;
      try {
        const res = await fetch(`/api/hse-tickets/${ticketId}/comments`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ content }),
        });

        if (!res.ok) throw new Error('Failed to add comment');
        const newComment = await res.json();

        const newLog = {
          id: `log-${Date.now()}`,
          ticketId,
          action: 'Comment added',
          timestamp: new Date().toISOString(),
          performedByName: currentUser.name,
          performedByRole: currentUser.role,
        };

        setHseTickets((prevTickets) =>
          prevTickets.map((t) => {
            if (t.id !== ticketId) return t;
            return {
              ...t,
              comments: [...t.comments, newComment],
              updatedAt: newComment.createdAt,
              activityLogs: [...t.activityLogs, newLog],
            };
          })
        );
      } catch (err) {
        console.error(err);
        alert('Error posting comment. Please try again.');
      }
    };

    const handleDeleteHSETicket = async (ticketId: string) => {
      if (!token || !currentUser) return;
      try {
        const res = await fetch(`/api/hse-tickets/${ticketId}`, {
          method: 'DELETE',
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });

        if (!res.ok) throw new Error('Failed to delete HSE ticket');

        setHseTickets((prevTickets) => prevTickets.filter((t) => t.id !== ticketId));
        navigateBackToList();
      } catch (err) {
        console.error(err);
        alert('Error deleting HSE ticket. Please try again.');
      }
    };

    // User-relevant API calls

    const handleAddUser = async (data: {
      name: string;
      email: string;
      username: string;
      role: UserRole;
      password?: string;
      avatar?: string;
      department?: string;
      designation?: string;
      isDepartmentHead?: boolean;
      loginEnabled?: boolean;
    }) => {
      if (!token || !currentUser) return;
      try {
        const res = await fetch('/api/users', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(data),
        });

        if (!res.ok) {
          const errData = await res.json();
          throw new Error(errData.error || 'Failed to add user');
        }

        const newUser = await res.json();
        setUsers((prevUsers) => [...prevUsers, newUser]);
      } catch (err) {
        console.error(err);
        const errMsg = err instanceof Error ? err.message : 'Error creating user. Please try again.';
        alert(errMsg);
      }
    };

    // Handle deleting users (IT only)
    const handleDeleteUser = async (userId: string) => {
      if (!token || !currentUser) return;
      try {
        const res = await fetch(`/api/users/${userId}`, {
          method: 'DELETE',
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });

        if (!res.ok) {
          const errData = await res.json();
          throw new Error(errData.error || 'Failed to delete user');
        }

        setUsers((prevUsers) => prevUsers.filter((u) => u.id !== userId));
      } catch (err) {
        console.error(err);
        const errMsg = err instanceof Error ? err.message : 'Error deleting user. Please try again.';
        alert(errMsg);
      }
    };

    // Handle offboarding users (IT only)
    const handleOffboardUser = async (userId: string, reason: string, offboardDate: string) => {
      if (!token || !currentUser) return;
      try {
        const res = await fetch(`/api/users/${userId}/offboard`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ reason, offboarded_at: offboardDate }),
        });

        if (!res.ok) {
          const errData = await res.json();
          throw new Error(errData.error || 'Failed to offboard user');
        }

        setUsers((prevUsers) =>
          prevUsers.map((u) =>
            u.id === userId
              ? {
                ...u,
                is_active: 0,
                offboarded_at: offboardDate,
                offboarded_by: currentUser.id,
                offboard_reason: reason,
              }
              : u
          )
        );
      } catch (err) {
        console.error(err);
        const errMsg = err instanceof Error ? err.message : 'Error offboarding user. Please try again.';
        alert(errMsg);
      }
    };

    // Handle updating users (IT only)
    const handleUpdateUser = async (
      userId: string,
      data: {
        name: string;
        email?: string | null;
        department?: string | null;
        designation?: string | null;
        avatar?: string | null;
        role?: string | null;
        isDepartmentHead: boolean;
        loginEnabled: boolean;
      }
    ) => {
      if (!token || !currentUser) return;
      try {
        const res = await fetch(`/api/users/${userId}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(data),
        });

        if (!res.ok) {
          const errData = await res.json();
          throw new Error(errData.error || 'Failed to update user');
        }

        const updatedUser = await res.json();
        setUsers((prevUsers) =>
          prevUsers.map((u) =>
            u.id === userId
              ? {
                ...u,
                name: updatedUser.name,
                email: updatedUser.email,
                department: updatedUser.department,
                designation: updatedUser.designation,
                avatar: updatedUser.avatar,
                role: updatedUser.role,
                isDepartmentHead: updatedUser.isDepartmentHead,
                loginEnabled: updatedUser.loginEnabled,
              }
              : u
          )
        );
      } catch (err) {
        console.error(err);
        const errMsg = err instanceof Error ? err.message : 'Error updating user. Please try again.';
        alert(errMsg);
      }
    };

    // Factory User-relevant API calls

    const handleAddFactoryUser = async (data: {
      name: string;
      email: string;
      username: string;
      role: UserRole;
      password?: string;
      avatar?: string;
      department?: string;
      designation?: string;
      isDepartmentHead?: boolean;
      loginEnabled?: boolean;
      defaultShift?: string;
    }) => {
      if (!token || !currentUser) return;
      try {
        const res = await fetch('/api/factory/users', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(data),
        });

        if (!res.ok) {
          const errData = await res.json();
          throw new Error(errData.error || 'Failed to add factory user');
        }

        const newUser = await res.json();
        setFactoryUsers((prevUsers) => [...prevUsers, newUser]);
      } catch (err) {
        console.error(err);
        const errMsg = err instanceof Error ? err.message : 'Error creating factory user. Please try again.';
        alert(errMsg);
      }
    };

    const handleDeleteFactoryUser = async (userId: string) => {
      if (!token || !currentUser) return;
      try {
        const res = await fetch(`/api/factory/users/${userId}`, {
          method: 'DELETE',
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });

        if (!res.ok) {
          const errData = await res.json();
          throw new Error(errData.error || 'Failed to delete factory user');
        }

        setFactoryUsers((prevUsers) => prevUsers.filter((u) => u.id !== userId));
      } catch (err) {
        console.error(err);
        const errMsg = err instanceof Error ? err.message : 'Error deleting factory user. Please try again.';
        alert(errMsg);
      }
    };

    const handleOffboardFactoryUser = async (userId: string, reason: string, offboardDate: string) => {
      if (!token || !currentUser) return;
      try {
        const res = await fetch(`/api/factory/users/${userId}/offboard`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ reason, offboarded_at: offboardDate }),
        });

        if (!res.ok) {
          const errData = await res.json();
          throw new Error(errData.error || 'Failed to offboard factory user');
        }

        setFactoryUsers((prevUsers) =>
          prevUsers.map((u) =>
            u.id === userId
              ? {
                ...u,
                is_active: 0,
                offboarded_at: offboardDate,
                offboarded_by: currentUser.id,
                offboard_reason: reason,
              }
              : u
          )
        );
      } catch (err) {
        console.error(err);
        const errMsg = err instanceof Error ? err.message : 'Error offboarding factory user. Please try again.';
        alert(errMsg);
      }
    };

    const handleUpdateFactoryUser = async (
      userId: string,
      data: {
        name: string;
        email: string | null;
        department?: string | null;
        designation?: string | null;
        avatar?: string | null;
        isDepartmentHead?: boolean;
        loginEnabled?: boolean;
        defaultShift?: string;
      }
    ) => {
      if (!token || !currentUser) return;
      try {
        const res = await fetch(`/api/factory/users/${userId}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(data),
        });

        if (!res.ok) {
          const errData = await res.json();
          throw new Error(errData.error || 'Failed to update factory user');
        }

        const updatedUser = await res.json();
        setFactoryUsers((prevUsers) =>
          prevUsers.map((u) =>
            u.id === userId
              ? {
                ...u,
                name: updatedUser.name,
                email: updatedUser.email,
                department: updatedUser.department,
                designation: updatedUser.designation,
                avatar: updatedUser.avatar,
                isDepartmentHead: updatedUser.isDepartmentHead,
                loginEnabled: updatedUser.loginEnabled,
                defaultShift: updatedUser.defaultShift,
              }
              : u
          )
        );
      } catch (err) {
        console.error(err);
        const errMsg = err instanceof Error ? err.message : 'Error updating factory user. Please try again.';
        alert(errMsg);
      }
    };

    // External User handlers
    const handleAddExternalUser = async (data: { username: string; password: string }) => {
      if (!token || !currentUser) return;
      try {
        const res = await fetch('/api/external/users', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(data),
        });

        const responseText = await res.clone().text();
        let responseData: CreateExternalUserResponse & { error?: string };
        try {
          responseData = JSON.parse(responseText) as CreateExternalUserResponse & { error?: string };
        } catch {
          throw new Error(`Failed to create external user (HTTP ${res.status}). Server returned a non-JSON response.`);
        }

        if (!res.ok) {
          throw new Error(responseData.error || 'Failed to add external user');
        }

        setExternalUsers((prevUsers) => [...prevUsers, responseData]);
      } catch (err) {
        console.error(err);
        const errMsg = err instanceof Error ? err.message : 'Error creating external user. Please try again.';
        alert(errMsg);
      }
    };

    const handleDeleteExternalUser = async (userId: string) => {
      if (!token || !currentUser) return;
      try {
        const res = await fetch(`/api/external/users/${userId}`, {
          method: 'DELETE',
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });

        if (!res.ok) {
          const errData = await res.json();
          throw new Error(errData.error || 'Failed to delete external user');
        }

        setExternalUsers((prevUsers) => prevUsers.filter((u) => u.id !== userId));
      } catch (err) {
        console.error(err);
        const errMsg = err instanceof Error ? err.message : 'Error deleting external user. Please try again.';
        alert(errMsg);
      }
    };

    const handleUpdateExternalUser = async (userId: string, data: { username: string; password?: string }) => {
      if (!token || !currentUser) return;
      try {
        const res = await fetch(`/api/external/users/${userId}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(data),
        });

        if (!res.ok) {
          const errData = await res.json();
          throw new Error(errData.error || 'Failed to update external user');
        }

        const updatedUser = await res.json();
        setExternalUsers((prevUsers) =>
          prevUsers.map((u) =>
            u.id === userId
              ? {
                ...u,
                username: updatedUser.username,
              }
              : u
          )
        );
      } catch (err) {
        console.error(err);
        const errMsg = err instanceof Error ? err.message : 'Error updating external user. Please try again.';
        alert(errMsg);
      }
    };

    // Field User handlers
    const handleAddFieldUser = async (data: {
      name: string;
      email: string;
      username: string;
      password?: string;
      avatar?: string;
      department?: string;
      designation?: string;
      active: boolean;
    }) => {
      if (!token || !currentUser) return;
      try {
        const res = await fetch('/api/field/users', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(data),
        });

        const responseText = await res.clone().text();
        let responseData: CreateExternalUserResponse & { error?: string };
        try {
          responseData = JSON.parse(responseText) as CreateExternalUserResponse & { error?: string };
        } catch {
          throw new Error(`Failed to create field user (HTTP ${res.status}). Server returned a non-JSON response.`);
        }

        if (!res.ok) {
          throw new Error(responseData.error || 'Failed to add field user');
        }

        setFieldUsers((prevUsers) => [...prevUsers, responseData]);
      } catch (err) {
        console.error(err);
        const errMsg = err instanceof Error ? err.message : 'Error creating field user. Please try again.';
        alert(errMsg);
      }
    };

    const handleDeleteFieldUser = async (userId: string) => {
      if (!token || !currentUser) return;
      try {
        const res = await fetch(`/api/field/users/${userId}`, {
          method: 'DELETE',
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });

        if (!res.ok) {
          const errData = await res.json();
          throw new Error(errData.error || 'Failed to delete field user');
        }

        setFieldUsers((prevUsers) => prevUsers.filter((u) => u.id !== userId));
      } catch (err) {
        console.error(err);
        const errMsg = err instanceof Error ? err.message : 'Error deleting field user. Please try again.';
        alert(errMsg);
      }
    };

    const handleOffboardFieldUser = async (userId: string, reason: string, offboardDate: string) => {
      if (!token || !currentUser) return;
      try {
        const res = await fetch(`/api/field/users/${userId}/offboard`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ reason, offboarded_at: offboardDate }),
        });

        if (!res.ok) {
          const errData = await res.json();
          throw new Error(errData.error || 'Failed to offboard field user');
        }

        setFieldUsers((prevUsers) =>
          prevUsers.map((u) =>
            u.id === userId
              ? {
                ...u,
                is_active: 0,
                offboarded_at: offboardDate,
                offboarded_by: currentUser.id,
                offboard_reason: reason,
              }
              : u
          )
        );
      } catch (err) {
        console.error(err);
        const errMsg = err instanceof Error ? err.message : 'Error offboarding field user. Please try again.';
        alert(errMsg);
      }
    };

    const handleUpdateFieldUser = async (
      userId: string,
      data: {
        name: string;
        email: string | null;
        department?: string | null;
        designation?: string | null;
        avatar?: string | null;
        active?: boolean;
      }
    ) => {
      if (!token || !currentUser) return;
      try {
        const res = await fetch(`/api/field/users/${userId}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(data),
        });

        if (!res.ok) {
          const errData = await res.json();
          throw new Error(errData.error || 'Failed to update field user');
        }

        const updatedUser = await res.json();
        setFieldUsers((prevUsers) =>
          prevUsers.map((u) =>
            u.id === userId
              ? {
                ...u,
                name: updatedUser.name,
                email: updatedUser.email,
                department: updatedUser.department,
                designation: updatedUser.designation,
                avatar: updatedUser.avatar,
                ...(updatedUser.is_active !== undefined && { is_active: updatedUser.is_active }),
              }
              : u
          )
        );
      } catch (err) {
        console.error(err);
        const errMsg = err instanceof Error ? err.message : 'Error updating field user. Please try again.';
        alert(errMsg);
      }
    };

    // Non HQ User handlers
    const handleAddNonHqUser = async (data: {
      name: string;
      email: string;
      username: string;
      password?: string;
      avatar?: string;
      department?: string;
      designation?: string;
      isDepartmentHead?: boolean;
      loginEnabled?: boolean;
      defaultShift?: string;
      active: boolean;
    }) => {
      if (!token || !currentUser) return;
      try {
        const res = await fetch('/api/non-hq/users', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(data),
        });

        const responseText = await res.clone().text();
        let responseData: CreateExternalUserResponse & { error?: string };
        try {
          responseData = JSON.parse(responseText) as CreateExternalUserResponse & { error?: string };
        } catch {
          throw new Error(`Failed to create non hq user (HTTP ${res.status}). Server returned a non-JSON response.`);
        }

        if (!res.ok) {
          throw new Error(responseData.error || 'Failed to add non hq user');
        }

        setNonHqUsers((prevUsers) => [...prevUsers, responseData]);
      } catch (err) {
        console.error(err);
        const errMsg = err instanceof Error ? err.message : 'Error creating non hq user. Please try again.';
        alert(errMsg);
      }
    };

    const handleDeleteNonHqUser = async (userId: string) => {
      if (!token || !currentUser) return;
      try {
        const res = await fetch(`/api/non-hq/users/${userId}`, {
          method: 'DELETE',
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });

        if (!res.ok) {
          const errData = await res.json();
          throw new Error(errData.error || 'Failed to delete non hq user');
        }

        setNonHqUsers((prevUsers) => prevUsers.filter((u) => u.id !== userId));
      } catch (err) {
        console.error(err);
        const errMsg = err instanceof Error ? err.message : 'Error deleting non hq user. Please try again.';
        alert(errMsg);
      }
    };

    const handleOffboardNonHqUser = async (userId: string, reason: string, offboardDate: string) => {
      if (!token || !currentUser) return;
      try {
        const res = await fetch(`/api/non-hq/users/${userId}/offboard`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ reason, offboarded_at: offboardDate }),
        });

        if (!res.ok) {
          const errData = await res.json();
          throw new Error(errData.error || 'Failed to offboard non hq user');
        }

        setNonHqUsers((prevUsers) =>
          prevUsers.map((u) =>
            u.id === userId
              ? {
                ...u,
                is_active: 0,
                offboarded_at: offboardDate,
                offboarded_by: currentUser.id,
                offboard_reason: reason,
              }
              : u
          )
        );
      } catch (err) {
        console.error(err);
        const errMsg = err instanceof Error ? err.message : 'Error offboarding non hq user. Please try again.';
        alert(errMsg);
      }
    };

    const handleUpdateNonHqUser = async (
      userId: string,
      data: {
        name: string;
        email: string | null;
        department?: string | null;
        designation?: string | null;
        avatar?: string | null;
        isDepartmentHead?: boolean;
        loginEnabled?: boolean;
        defaultShift?: string;
        active?: boolean;
      }
    ) => {
      if (!token || !currentUser) return;
      try {
        const res = await fetch(`/api/non-hq/users/${userId}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(data),
        });

        if (!res.ok) {
          const errData = await res.json();
          throw new Error(errData.error || 'Failed to update non hq user');
        }

        const updatedUser = await res.json();
        setNonHqUsers((prevUsers) =>
          prevUsers.map((u) =>
            u.id === userId
              ? {
                ...u,
                name: updatedUser.name,
                email: updatedUser.email,
                department: updatedUser.department,
                designation: updatedUser.designation,
                avatar: updatedUser.avatar,
                isDepartmentHead: updatedUser.isDepartmentHead,
                loginEnabled: updatedUser.loginEnabled,
                ...(updatedUser.is_active !== undefined && { is_active: updatedUser.is_active }),
              }
              : u
          )
        );
      } catch (err) {
        console.error(err);
        const errMsg = err instanceof Error ? err.message : 'Error updating non hq user. Please try again.';
        alert(errMsg);
      }
    };

    const appendLocalTimelineNode = (assetId: string, node: AssetTimelineNode) => {
      setAssetTimelines((prev) => {
        const existing = prev[assetId];
        if (!existing) return prev;
        return {
          ...prev,
          [assetId]: [node, ...existing],
        };
      });
    };

    // Inventory Tracking handlers
    const handleCreateInventory = async (data: {
      company: string;
      entity?: InventoryEntity | null;
      category: InventoryCategory;
      details: string;
      device_id: string;
      sn_mac_address: string;
      assigned_user_id: string | null;
      assignment_scope: 'user' | 'entity' | null;
      location: string | null;
      attachment: string | null;
    }) => {
      if (!token || !currentUser) return;
      // Enforce device ID format server-side: HC-Manufacturer-Category-0001
      // Sequence recalculated from current inventory matching manufacturer + category.
      const generatedDeviceId = generateDeviceId({
        manufacturer: data.company,
        category: data.category,
        inventory,
      });
      if (!isValidDeviceId(generatedDeviceId)) {
        throw new Error('Generated device ID is invalid.');
      }

      const payload: Record<string, unknown> = {
        company: data.company,
        entity: data.entity ?? null,
        category: data.category,
        details: data.details,
        device_id: generatedDeviceId,
        sn_mac_address: data.sn_mac_address,
        assigned_user_id: data.assigned_user_id,
        assignment_scope: data.assignment_scope,
        location: data.location,
        attachment: data.attachment,
      };

      const res = await fetch('/api/inventory', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || 'Failed to register inventory');
      }

      const newInventory = await res.json();
      const newInventory: Inventory = await res.json();
      setInventory((prevInventory) => [newInventory, ...prevInventory]);

      const initialNodes: AssetTimelineNode[] = [
        {
          id: `atl-stock-${Date.now()}`,
          asset_id: newInventory.id,
          node_type: 'Stock',
          title: 'Registered in Stock',
          performed_by_id: currentUser.id,
          performed_by_name: currentUser.name,
          created_at: newInventory.created_at,
          images: [],
        },
      ];
      if (newInventory.status === 'Assigned' || newInventory.assignment_scope === 'entity') {
        initialNodes.unshift({
          id: `atl-assign-${Date.now() + 1}`,
          asset_id: newInventory.id,
          node_type: 'Assign',
          title:
            newInventory.assignment_scope === 'entity'
              ? `Assigned to ${newInventory.location || 'Entity Pool'}`
              : `Assigned to ${newInventory.assigned_user_name || 'User'}`,
          to_user_id: newInventory.assigned_user_id,
          to_user_name: newInventory.assigned_user_name,
          to_entity: newInventory.entity,
          to_location: newInventory.location,
          assignment_scope: newInventory.assignment_scope,
          performed_by_id: currentUser.id,
          performed_by_name: currentUser.name,
          created_at: new Date().toISOString(),
          images: [],
        });
      }
      setAssetTimelines((prev) => ({ ...prev, [newInventory.id]: initialNodes }));
      setIsRegisterInventoryModalOpen(false);

      if (newInventory.status === 'Assigned') {
        setInvSubTab('assigned');
      } else {
        setInvSubTab('stocked');
      }
      setInvSearchQuery('');
      setInvCompanyFilter('all');
      setInvEntityFilter('all');
    };

    const handleUpdateInventory = async (
      id: string,
      patch: {
        status?: InventoryStatus;
        assigned_user_id?: string | null;
      }
    ) => {
      if (!token || !currentUser) return;
      try {
        const prevAsset = inventory.find((a) => a.id === id);
        const res = await fetch(`/api/inventory/${id}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(patch),
        });

        if (!res.ok) {
          const errData = await res.json();
          throw new Error(errData.error || 'Failed to update inventory');
        }

        const updatedInventory = await res.json();
        const updatedInventory: Inventory = await res.json();
        setInventory((prevInventory) => prevInventory.map((a) => (a.id === id ? updatedInventory : a)));

        if (prevAsset && prevAsset.status === 'Assigned' && updatedInventory.status === 'Stocked') {
          appendLocalTimelineNode(id, {
            id: `atl-unassign-${Date.now()}`,
            asset_id: id,
            node_type: 'Un-Assign',
            title: `Un-Assigned from ${prevAsset.assigned_user_name || prevAsset.location || 'Holder'}`,
            from_user_id: prevAsset.assigned_user_id,
            from_user_name: prevAsset.assigned_user_name,
            from_location: prevAsset.location,
            performed_by_id: currentUser.id,
            performed_by_name: currentUser.name,
            created_at: updatedInventory.updated_at || new Date().toISOString(),
            images: [],
          });
        } else if (prevAsset && patch.status === 'Stocked' && prevAsset.status !== 'Stocked') {
          appendLocalTimelineNode(id, {
            id: `atl-stock-${Date.now()}`,
            asset_id: id,
            node_type: 'Stock',
            title: 'Returned to Stock',
            performed_by_id: currentUser.id,
            performed_by_name: currentUser.name,
            created_at: updatedInventory.updated_at || new Date().toISOString(),
            images: [],
          });
        }
      } catch (err) {
        console.error(err);
        const errMsg = err instanceof Error ? err.message : 'Error updating inventory. Please try again.';
        alert(errMsg);
      }
    };

    const handleAssignInventory = async (
  const handleAssignOrRotateInventory = async (
      id: string,
      entity: InventoryEntity | null,
      userId: string | null,
      deviceId: string,
      assignmentScope: 'user' | 'entity' | null,
      location: string | null
    location: string | null,
      notes?: string
    ) => {
        if (!token || !currentUser) return;

        const res = await fetch(`/api/inventory/${id}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            status: assignmentScope === 'entity' ? 'Stocked' : 'Assigned',
            assigned_user_id: assignmentScope === 'entity' ? null : userId,
            entity: entity ?? undefined,
            assignment_scope: assignmentScope,
            location,
            device_id: deviceId,
          }),
        });
        const prevAsset = inventory.find((a) => a.id === id);
        const isRotate = assignModalMode === 'rotate';

        let res: Response | null = null;
        if (isRotate) {
          res = await fetch(`/api/inventory/${id}/rotate`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              entity: entity ?? undefined,
              userId: assignmentScope === 'entity' ? null : userId,
              assignment_scope: assignmentScope,
              location,
              notes,
            }),
          });
          // Graceful fallback while backend /rotate endpoint is not yet implemented
          if (res.status === 404) {
            res = null;
          }
        }

        if (!res) {
          res = await fetch(`/api/inventory/${id}`, {
            method: 'PATCH',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              status: assignmentScope === 'entity' ? 'Stocked' : 'Assigned',
              assigned_user_id: assignmentScope === 'entity' ? null : userId,
              entity: entity ?? undefined,
              assignment_scope: assignmentScope,
              location,
              device_id: deviceId,
            }),
          });
        }

        if (!res.ok) {
          const errData = await res.json();
          throw new Error(errData.error || 'Failed to assign inventory');
          throw new Error(errData.error || (isRotate ? 'Failed to rotate asset' : 'Failed to assign inventory'));
        }

        const updatedInventory = await res.json();
        const updatedInventory: Inventory = await res.json();
        setInventory((prevInventory) => prevInventory.map((a) => (a.id === id ? updatedInventory : a)));

        const newTargetName =
          assignmentScope === 'entity'
            ? `${location || 'Entity Pool'}${entity ? ` (${entity})` : ''}`
            : updatedInventory.assigned_user_name ||
            allAssignableUsers.find((u) => u.id === userId)?.name ||
            'User';

        appendLocalTimelineNode(id, {
          id: `atl-${isRotate ? 'rotate' : 'assign'}-${Date.now()}`,
          asset_id: id,
          node_type: isRotate ? 'Rotate' : 'Assign',
          title: isRotate
            ? `Rotated from ${prevAsset?.assigned_user_name || prevAsset?.location || 'Previous Holder'} to ${newTargetName}`
            : `Assigned to ${newTargetName}`,
          notes: notes || null,
          from_user_id: isRotate ? prevAsset?.assigned_user_id : null,
          from_user_name: isRotate ? prevAsset?.assigned_user_name : null,
          from_location: isRotate ? prevAsset?.location : null,
          to_user_id: assignmentScope === 'entity' ? null : userId,
          to_user_name: assignmentScope === 'entity' ? null : newTargetName,
          to_entity: entity,
          to_location: location,
          assignment_scope: assignmentScope,
          performed_by_id: currentUser.id,
          performed_by_name: currentUser.name,
          created_at: updatedInventory.updated_at || new Date().toISOString(),
          images: [],
        });

        setSelectedInventoryIdForAssign(null);
      };

    const handleUploadTimelineImages = async (assetId: string, nodeId: string, files: FileList) => {
      if (!token || !currentUser) return;

      const formData = new FormData();
      Array.from(files).forEach((file) => formData.append('images', file));

      let uploadedImages: AssetTimelineImage[] | null = null;
      try {
        const res = await fetch(`/api/inventory/${assetId}/timeline/${nodeId}/images`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
          },
          body: formData,
        });

        if (res.ok) {
          const data = await res.json();
          uploadedImages = Array.isArray(data.images) ? data.images : [data];
        } else if (res.status !== 404) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.error || 'Failed to upload image.');
        }
      } catch (err) {
        if (err instanceof Error && !err.message.includes('Failed to fetch')) {
          throw err;
        }
      }

      // Frontend preview fallback when backend endpoint is not yet implemented
      if (!uploadedImages) {
        uploadedImages = await Promise.all(
          Array.from(files).map(
            (file, idx) =>
              new Promise<AssetTimelineImage>((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = () =>
                  resolve({
                    id: `img-local-${Date.now()}-${idx}`,
                    node_id: nodeId,
                    asset_id: assetId,
                    file_name: file.name,
                    file_url: reader.result as string,
                    mime_type: file.type,
                    file_size: file.size,
                    uploaded_by_id: currentUser.id,
                    uploaded_by_name: currentUser.name,
                    uploaded_at: new Date().toISOString(),
                  });
                reader.onerror = () => reject(new Error(`Failed to read ${file.name}`));
                reader.readAsDataURL(file);
              })
          )
        );
      }

      setAssetTimelines((prev) => ({
        ...prev,
        [assetId]: (prev[assetId] || []).map((node) =>
          node.id === nodeId ? { ...node, images: [...(node.images || []), ...uploadedImages!] } : node
        ),
      }));
    };

    const handleDeleteTimelineImage = async (assetId: string, nodeId: string, imageId: string) => {
      if (!token) return;
      try {
        const res = await fetch(`/api/inventory/${assetId}/timeline/${nodeId}/images/${imageId}`, {
          method: 'DELETE',
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });
        if (!res.ok && res.status !== 404) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.error || 'Failed to remove picture.');
        }
        setAssetTimelines((prev) => ({
          ...prev,
          [assetId]: (prev[assetId] || []).map((node) =>
            node.id === nodeId
              ? { ...node, images: (node.images || []).filter((img) => img.id !== imageId) }
              : node
          ),
        }));
      } catch (err) {
        console.error(err);
        alert(err instanceof Error ? err.message : 'Failed to remove picture.');
      }
    };

    const handleDeleteInventory = async (id: string) => {
      if (!token || !currentUser) return;
      try {
        const res = await fetch(`/api/inventory/${id}`, {
          method: 'DELETE',
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });

        if (!res.ok) {
          const errData = await res.json();
          throw new Error(errData.error || 'Failed to delete inventory');
        }

        setInventory((prevInventory) => prevInventory.filter((a) => a.id !== id));
        if (selectedAssetId === id) {
          navigateBackToList();
        }
      } catch (err) {
        console.error(err);
        const errMsg = err instanceof Error ? err.message : 'Error deleting inventory. Please try again.';
        alert(errMsg);
      }
    };

    const handleViewInventoryDetails = (inventoryItem: Inventory) => {
      setSelectedInventory(inventoryItem);
      navigateToAsset(inventoryItem.id);
    };

    // Loading state skeleton screen
    if (loading) {
      return (
        <div className="login-page" style={{ flexDirection: 'column', gap: '1.0625rem' }}>
          <div
            style={{
              width: '2.125rem',
              height: '2.125rem',
              border: '0.1594rem solid var(--border-color)',
              borderTopColor: 'var(--color-primary)',
              borderRadius: '50%',
              animation: 'spin 1s linear infinite',
            }}
          ></div>
          <span style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>Initializing support desk session...</span>
          <style>{`
          @keyframes spin {
            to { transform: rotate(360deg); }
          }
        `}</style>
        </div>
      );
    }

    if (!currentUser || !token) {
      return <Login onLoginSuccess={handleLoginSuccess} />;
    }

    if (currentUser.needsPasswordReset === 1) {
      return <PasswordReset token={token} currentUser={currentUser} onResetSuccess={handlePasswordResetSuccess} />;
    }

    return (
      <div className="app-container">
        {/* Header navigation */}
        <Header
          currentUser={currentUser}
          activeTab={activeTab}
          setActiveTab={navigateToTab}
          onLogout={handleLogout}
          onChangePasswordClick={() => setIsPasswordModalOpen(true)}
          cvGeneratorAllowed={cvGeneratorAllowed}
          docGeneratorAllowed={docGeneratorAllowed}
        />

        {/* Main Section */}
        <main className="main-content">
          {/* Dynamic page container */}
          <section className="page-body">
            {currentTicket ? (
              <TicketDetails
                ticket={currentTicket}
                currentUser={currentUser}
                users={allAssignableUsers}
                itUsers={itUsers}
                inventory={inventory}
                onBack={navigateBackToList}
                onUpdateStatus={handleUpdateStatus}
                onAssignTicket={handleAssignTicket}
                onAddComment={handleAddComment}
                onEditTicket={handleEditTicket}
                onDeleteTicket={handleDeleteTicket}
                onOpenAsset={(assetId) => navigateToAsset(assetId)}
              />
            ) : currentAsset ? (
              <AssetDetails
                asset={currentAsset}
                timelineNodes={assetTimelines[currentAsset.id] || buildFallbackTimeline(currentAsset)}
                timelineLoading={assetTimelineLoading}
                linkedTickets={tickets.filter((t) => t.assetId === currentAsset.id)}
                users={allAssignableUsers}
                currentUser={currentUser}
                onBack={navigateBackToList}
                onAssignClick={(assetId) => {
                  setAssignModalMode('assign');
                  setSelectedInventoryIdForAssign(assetId);
                }}
                onRotateClick={(assetId) => {
                  setAssignModalMode('rotate');
                  setSelectedInventoryIdForAssign(assetId);
                }}
                onUnassignClick={(asset) => {
                  if (!window.confirm(`Are you sure you want to un-assign ${asset.device_id}?`)) {
                    return;
                  }
                  handleUpdateInventory(asset.id, { status: 'Stocked', assigned_user_id: null });
                }}
                onStatusChange={(assetId, nextStatus) => handleUpdateInventory(assetId, { status: nextStatus })}
                onUploadTimelineImages={handleUploadTimelineImages}
                onDeleteTimelineImage={handleDeleteTimelineImage}
                onOpenTicket={(ticketId) => navigateToTicket('tickets', ticketId)}
              />
            ) : activeTab === 'noticeboard' ? (
              <NoticeBoard
                notices={notices}
                currentUser={currentUser}
                onCreateNoticeClick={() => setIsCreateNoticeOpen(true)}
                onEditNoticeClick={(noticeId) => setSelectedNoticeId(noticeId)}
                loading={loading}
              />
            ) : activeTab === 'tickets' ? (
              <TicketList
                tickets={tickets}
                users={users}
                currentUser={currentUser}
                onSelectTicket={(id) => navigateToTicket('tickets', id)}
                onCreateTicketClick={() => setIsCreateModalOpen(true)}
                searchQuery={searchQuery}
                setSearchQuery={setSearchQuery}
                loading={loading}
              />
            ) : activeTab === 'users' && currentUser.role === 'it' ? (
              <UserManagement
                users={users}
                allUsers={allAssignableUsers}
                currentUser={currentUser}
                token={token}
                onAddUser={handleAddUser}
                onDeleteUser={handleDeleteUser}
                onOffboardUser={handleOffboardUser}
                onUpdateUser={handleUpdateUser}
                loading={loading}
              />
            ) : activeTab === 'factory_users' && (currentUser.role === 'factory_it' || currentUser.role === 'it') ? (
              <FactoryUserManagement
                users={factoryUsers}
                allUsers={allAssignableUsers}
                currentUser={currentUser}
                token={token}
                onAddUser={handleAddFactoryUser}
                onDeleteUser={handleDeleteFactoryUser}
                onOffboardUser={handleOffboardFactoryUser}
                onUpdateUser={handleUpdateFactoryUser}
                loading={loading}
              />
            ) : activeTab === 'external_users' && currentUser.role === 'it' ? (
              <ExternalUserManagement
                users={externalUsers}
                allUsers={allAssignableUsers}
                currentUser={currentUser}
                token={token}
                onAddUser={handleAddExternalUser}
                onDeleteUser={handleDeleteExternalUser}
                onUpdateUser={handleUpdateExternalUser}
                loading={loading}
              />
            ) : activeTab === 'field_users' && currentUser.role === 'it' ? (
              <FieldUserManagement
                users={fieldUsers}
                allUsers={allAssignableUsers}
                currentUser={currentUser}
                token={token}
                onAddUser={handleAddFieldUser}
                onDeleteUser={handleDeleteFieldUser}
                onUpdateUser={handleUpdateFieldUser}
                onOffboardUser={handleOffboardFieldUser}
                loading={loading}
              />
            ) : activeTab === 'non_hq_users' && currentUser.role === 'it' ? (
              <NonHqUserManagement
                users={nonHqUsers}
                allUsers={allAssignableUsers}
                currentUser={currentUser}
                token={token}
                onAddUser={handleAddNonHqUser}
                onDeleteUser={handleDeleteNonHqUser}
                onUpdateUser={handleUpdateNonHqUser}
                onOffboardUser={handleOffboardNonHqUser}
                loading={loading}
              />
            ) : activeTab === 'inventory' ? (
              <InventoryTab
                inventory={inventory}
                users={allAssignableUsers}
                currentUser={currentUser}
                defaultSubTab={invSubTab}
                defaultSearchQuery={invSearchQuery}
                defaultCompanyFilter={invCompanyFilter}
                defaultEntityFilter={invEntityFilter}
                onSubTabChange={setInvSubTab}
                onSearchChange={setInvSearchQuery}
                onCompanyFilterChange={setInvCompanyFilter}
                onEntityFilterChange={setInvEntityFilter}
                onRegisterClick={() => setIsRegisterInventoryModalOpen(true)}
                onAssignOpen={(id) => setSelectedInventoryIdForAssign(id)}
                onAssignOpen={(id) => {
                  setAssignModalMode('assign');
                  setSelectedInventoryIdForAssign(id);
                }}
                onRotateOpen={(id) => {
                  setAssignModalMode('rotate');
                  setSelectedInventoryIdForAssign(id);
                }}
                onUpdateInventory={handleUpdateInventory}
                onDeleteInventory={handleDeleteInventory}
                onRowClick={handleViewInventoryDetails}
                loading={loading}
              />
            ) : activeTab === 'attendance' ? (
              <Attendance
                currentUser={currentUser}
                allUsers={users}
                mode="hq"
                viewMode={attendanceViewMode}
                selectedUserId={attendanceSelectedUserId}
                onViewModeChange={handleAttendanceViewModeChange}
                onSelectedUserIdChange={handleAttendanceSelectedUserIdChange}
              />
            ) : activeTab === 'factory_attendance' ? (
              <Attendance
                currentUser={currentUser}
                allUsers={factoryUsers}
                mode="factory"
                viewMode={attendanceViewMode}
                selectedUserId={attendanceSelectedUserId}
                onViewModeChange={handleAttendanceViewModeChange}
                onSelectedUserIdChange={handleAttendanceSelectedUserIdChange}
              />
            ) : activeTab === 'leaves' ? (
              <LeaveManagement currentUser={currentUser} token={token!} />
            ) : activeTab === 'site_duties' ? (
              <SiteDutyManagement currentUser={currentUser} token={token!} />
            ) : activeTab === 'cv_generator' ? (
              <CVGenerator currentUser={currentUser} token={token!} allUsers={users} />
            ) : activeTab === 'document_generator' ? (
              <DocumentGenerator currentUser={currentUser} token={token!} allUsers={allAssignableUsers} />
            ) : activeTab === 'admin_tickets' ? (
              currentAdminTicket ? (
                <AdminTicketDetails
                  ticket={currentAdminTicket}
                  currentUser={currentUser}
                  allUsers={users}
                  onBack={navigateBackToList}
                  onUpdateStatus={handleUpdateAdminTicketStatus}
                  onRevertStatus={handleRevertAdminTicketStatus}
                  onAddComment={handleAddAdminComment}
                  onEditTicket={handleEditAdminTicket}
                  onDeleteTicket={handleDeleteAdminTicket}
                />
              ) : (
                <AdminTicketList
                  tickets={adminTickets}
                  currentUser={currentUser}
                  onSelectTicket={(id) => navigateToTicket('admin_tickets', id)}
                  onCreateTicketClick={() => setIsCreateAdminModalOpen(true)}
                  searchQuery={adminSearchQuery}
                  setSearchQuery={setAdminSearchQuery}
                  loading={loading}
                />
              )
            ) : activeTab === 'hse_tickets' ? (
              currentHSETicket ? (
                <HSETicketDetails
                  ticket={currentHSETicket}
                  currentUser={currentUser}
                  hseUsers={hseUsers}
                  onBack={navigateBackToList}
                  onUpdateStatus={handleUpdateHSEStatus}
                  onAssignTicket={handleAssignHSETicket}
                  onAddComment={handleAddHSEComment}
                  onDeleteTicket={handleDeleteHSETicket}
                />
              ) : (
                <HSETicketList
                  tickets={hseTickets}
                  currentUser={currentUser}
                  onSelectTicket={(id) => navigateToTicket('hse_tickets', id)}
                  onCreateTicketClick={() => setIsCreateHSEModalOpen(true)}
                  searchQuery={hseSearchQuery}
                  setSearchQuery={setHseSearchQuery}
                  loading={loading}
                />
              )
            ) : (
              <ActivityLog
                tickets={tickets}
                currentUser={currentUser}
                onSelectTicket={(id) => navigateToTicket('tickets', id)}
                loading={loading}
              />
            )}
          </section>
        </main>

        {/* Noticeboard Modal Layers */}
        {isCreateNoticeOpen && (
          <CreateNoticeModal
            isOpen={isCreateNoticeOpen}
            onClose={() => setIsCreateNoticeOpen(false)}
            onSubmit={handleCreateNotice}
          />
        )}

        {selectedNoticeId && (
          <EditNoticeModal
            noticeId={selectedNoticeId}
            notice={notices.find((n) => n.id === selectedNoticeId)}
            onClose={() => setSelectedNoticeId(null)}
            onUpdate={handleEditNotice}
          />
        )}

        {/* Creation Modal dialog */}
        <NewTicketModal
          isOpen={isCreateModalOpen}
          onClose={() => setIsCreateModalOpen(false)}
          users={allAssignableUsers}
          currentUser={currentUser}
          inventory={inventory}
          onSubmit={handleCreateTicket}
        />

        {/* Admin Ticket Creation Modal dialog */}
        <NewAdminTicketModal
          isOpen={isCreateAdminModalOpen}
          onClose={() => setIsCreateAdminModalOpen(false)}
          onSubmit={handleCreateAdminTicket}
        />

        {/* HSE Ticket Creation Modal dialog */}
        {isCreateHSEModalOpen && (
          <NewHSETicketModal
            isOpen={isCreateHSEModalOpen}
            onClose={() => setIsCreateHSEModalOpen(false)}
            onSubmit={handleCreateHSETicket}
          />
        )}

        {/* Change Password Modal */}
        {token && (
          <ChangePasswordModal isOpen={isPasswordModalOpen} onClose={() => setIsPasswordModalOpen(false)} token={token} />
        )}

        {/* Register Inventory Modal */}
        {isRegisterInventoryModalOpen && (
          <RegisterInventoryModal
            isOpen={isRegisterInventoryModalOpen}
            onClose={() => setIsRegisterInventoryModalOpen(false)}
            users={allAssignableUsers}
            inventory={inventory}
            onSubmit={handleCreateInventory}
          />
        )}

        {/* Assign Inventory Modal */}
        {/* Assign / Rotate Inventory Modal */}
        {selectedInventoryIdForAssign && (
          <AssignInventoryModal
            inventoryId={selectedInventoryIdForAssign}
            inventory={inventory}
            company={inventory.find((i) => i.id === selectedInventoryIdForAssign)?.company ?? ''}
            category={inventory.find((i) => i.id === selectedInventoryIdForAssign)?.category ?? 'Laptop'}
            users={allAssignableUsers}
            mode={assignModalMode}
            currentAsset={inventory.find((i) => i.id === selectedInventoryIdForAssign) ?? null}
            isOpen={!!selectedInventoryIdForAssign}
            onClose={() => setSelectedInventoryIdForAssign(null)}
            onSubmit={handleAssignInventory}
            onSubmit={handleAssignOrRotateInventory}
          />
        )}

        {/* Inventory Details Modal */}
        <InventoryDetailsModal
          isOpen={selectedInventory !== null}
          onClose={() => setSelectedInventory(null)}
          inventory={selectedInventory}
          users={allAssignableUsers}
        />
      </div>
    );
  }

  export default App;
