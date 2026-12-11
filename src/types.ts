import type { LucideIcon } from 'lucide-react';

// User Types
export type UserRole =
  | 'it'
  | 'employee'
  | 'manager'
  | 'executive'
  | 'factory_employee'
  | 'factory_it'
  | 'factory_manager'
  | 'external'
  | 'non_hq_user'
  | 'field_user';

export interface AppUser {
  id: string;
  name: string;
  email: string | null;
  username?: string;
  role: UserRole;
  needsPasswordReset?: number;
  department?: string | null;
  designation?: string | null;
  avatar?: string | null;
  isDepartmentHead?: number;
  loginEnabled?: number;
  casualLeaves?: number;
  annualLeaves?: number;
  medicalLeaves?: number;
  defaultShift?: string;
  is_active?: number;
  offboarded_at?: string;
  offboarded_by?: string;
  offboard_reason?: string;
}

export interface CreateExternalUserResponse {
  id: string;
  name: string;
  email: string | null;
  username: string;
  role: UserRole;
  avatar?: string;
  department?: string | null;
  designation?: string | null;
  isDepartmentHead: number;
  loginEnabled: number;
}

// Ticket Types
export type TicketType = 'hardware' | 'software' | 'maintenance' | 'upgrade' | 'installation' | 'email' | 'others';

export type TicketStatus =
  | 'open'
  | 'awaiting_it_approval'
  | 'awaiting_manager_approval'
  | 'awaiting_handover'
  | 'resolved'
  | 'rejected'
  | 'no_action_needed'
  | 'closed';

export interface TaggedUserRef {
  userId: string;
  userName: string;
  userUsername?: string;
}

export interface TicketComment {
  id: string;
  authorId: string;
  authorName: string;
  authorRole: UserRole;
  content: string;
  createdAt: string;
}

export interface Ticket {
  id: string;
  title: string;
  description: string;
  type: TicketType;
  status: TicketStatus;
  justification: string;
  createdAt: string;
  updatedAt: string;
  reporterId: string; // matches AppUser.id
  reporterName: string;
  reporterEmail: string;
  assigneeId?: string; // matches AppUser.id
  assigneeName?: string;
  quotation?: number;
  assetId?: string | null;
  assetDeviceId?: string | null;
  closureReason?: string | null;
  taggedUsers?: TaggedUserRef[];
  comments: TicketComment[];
  activityLogs: {
    id: string;
    action: string;
    timestamp: string;
    performedByName: string;
    performedByRole: UserRole;
  }[];
}

export interface AggregatedLog {
  id: string;
  action: string;
  timestamp: string;
  performedByName: string;
  performedByRole: UserRole;
  ticketId: string;
  ticketTitle: string;
}

// Admin Ticket Types
export type AdminTicketCategory =
  | 'staff_issue'
  | 'security'
  | 'maintenance'
  | 'cleaning_decoration'
  | 'mess_canteen'
  | 'travelling'
  | 'stationery_courier';

export type AdminTicketStatus =
  | 'awaiting_admin_manager'
  | 'awaiting_materials'
  | 'awaiting_technician'
  | 'awaiting_executive'
  | 'resolved'
  | 'rejected';

export interface AdminTicketComment {
  id: string;
  ticketId: string;
  authorId: string;
  authorName: string;
  authorRole: UserRole;
  content: string;
  createdAt: string;
}

export interface AdminTicket {
  id: string;
  description: string;
  category: AdminTicketCategory;
  status: AdminTicketStatus;
  previousStatus?: string | null;
  createdAt: string;
  updatedAt: string;
  reporterId: string;
  reporterName: string;
  reporterEmail: string;
  executiveId?: string;
  executiveName?: string;
  comments: AdminTicketComment[];
  activityLogs: {
    id: string;
    action: string;
    timestamp: string;
    performedByName: string;
    performedByRole: UserRole;
  }[];
}

// Holiday Types
export interface Holiday {
  date: string;
  name: string;
}

// Sidebar Types
export type ActiveTab =
  | 'noticeboard'
  | 'tickets'
  | 'admin_tickets'
  | 'hse_tickets'
  | 'users'
  | 'factory_users'
  | 'activity_log'
  | 'attendance'
  | 'factory_attendance'
  | 'leaves'
  | 'site_duties'
  | 'cv_generator'
  | 'document_generator'
  | 'users_statistics'
  | 'external_users'
  | 'field_users'
  | 'non_hq_users'
  | 'inventory';

export interface MenuItems {
  id?: ActiveTab;
  label: string;
  icon: LucideIcon;
  roles: UserRole[];
  notAllowedDepartments?: string[];
  children?: MenuItems[];
}

export interface ScreenOverrideUser {
  id: number;
  screen_name: string;
  user_id: string;
  granted_by: string;
  granted_at: string;
  user_name?: string;
  user_avatar?: string;
  user_role?: string;
}

// Attendance Types
export interface AttendanceLog {
  id: number;
  userId: string;
  name: string;
  ioTime: string;
  method: string;
  status: string;
  timestamp?: string;
}

// Leave Types
export type LeaveCategory = 'annual' | 'casual' | 'medical';
export type LeaveStatus = 'pending' | 'approved' | 'rejected';

export interface LeaveApplication {
  id: string;
  userId: string;
  userCode?: string;
  userName: string;
  category: LeaveCategory;
  startDate: string;
  endDate: string;
  reason: string;
  attachment?: string | null;
  status: LeaveStatus;
  appliedAt: string;
}

// Site Duty Types
export interface SiteDutyApplication {
  id: string;
  userId: string;
  userCode?: string;
  userName: string;
  siteName: string;
  reason: string;
  startDate: string;
  endDate: string;
  status: LeaveStatus; // Reusing LeaveStatus as it has pending, approved, rejected
  appliedAt: string;
}

// Notice Types
export type NoticeType = 'outage' | 'maintenance' | 'policy' | 'general';

// HSE Ticket Types
export type HSECategory =
  | 'human_resource'
  | 'hardware_equipment'
  | 'printed_material'
  | 'electrical_hazard'
  | 'general_hse'
  | 'fire_prevention'
  | 'hse_audit'
  | 'ppe'
  | 'sop_issuance'
  | 'hse_presentation'
  | 'third_party_cert'
  | 'trainings'
  | 'environmental'
  | 'demos_drills';

export type HSEStatus = 'open' | 'escalated' | 'in_progress' | 'rejected' | 'closed';

// Inventory Types
export type InventoryStatus = 'Stocked' | 'Assigned' | 'Under Repair' | 'Retired' | 'Lost' | 'Disposed';
export type InventoryCategory =
  | 'Laptop'
  | 'Monitor'
  | 'Mouse'
  | 'Keyboard'
  | 'Printer'
  | 'Mobile'
  | 'AccessPoint'
  | 'Switch'
  | 'Router'
  | 'IPPhones'
  | 'DoorLocks'
  | 'Charger';
export type InventoryEntity = 'HQ' | 'Factory' | 'External' | 'Others';

export interface Inventory {
  id: string;
  company: string;
  entity: InventoryEntity | null;
  category: InventoryCategory;
  details: string;
  device_id: string;
  sn_mac_address: string;
  status: InventoryStatus;
  assigned_user_id: string | null;
  assigned_user_name?: string | null;
  assignment_scope: 'user' | 'entity' | null;
  location?: string | null;
  attachment?: string | null;
  disposal_type?: 'salvage' | 'sell' | null;
  disposed_at?: string | null;
  stockNodeId?: string;
  created_at: string;
  updated_at: string;
}

export type AssetTimelineNodeType = 'Stock' | 'Assign' | 'Rotate' | 'Un-Assign' | 'Repair/Maintenance';

export interface AssetTimelineImage {
  id: string;
  node_id: string;
  asset_id: string;
  file_name: string;
  file_url?: string;
  mime_type?: string;
  file_size?: number;
  uploaded_by_id?: string;
  uploaded_by_name?: string;
  uploaded_at: string;
}

export interface AssetTimelineNode {
  id: string;
  asset_id: string;
  node_type: AssetTimelineNodeType;
  title: string;
  notes?: string | null;
  from_user_id?: string | null;
  from_user_name?: string | null;
  from_location?: string | null;
  to_user_id?: string | null;
  to_user_name?: string | null;
  to_entity?: InventoryEntity | null;
  to_location?: string | null;
  assignment_scope?: 'user' | 'entity' | null;
  ticket_id?: string | null;
  ticket_category?: TicketType | null;
  performed_by_id: string;
  performed_by_name: string;
  created_at: string;
  isLatest?: boolean;
  images?: AssetTimelineImage[];
}

export interface HSEComment {
  id: string;
  ticketId: string;
  authorId: string;
  authorName: string;
  authorRole: UserRole;
  content: string;
  createdAt: string;
}

export interface HSEActivityLog {
  id: string;
  ticketId: string;
  action: string;
  timestamp: string;
  performedByName: string;
  performedByRole: UserRole;
}

export interface HSETicket {
  id: string;
  description: string;
  category: HSECategory;
  status: HSEStatus;
  justification?: string;
  createdAt: string;
  updatedAt: string;
  reporterId: string;
  reporterName: string;
  reporterEmail: string;
  assigneeId?: string;
  assigneeName?: string;
  executiveId?: string;
  executiveName?: string;
  previousStatus?: string | null;
  comments: HSEComment[];
  activityLogs: HSEActivityLog[];
}

// Notice Interface with explicit language block payloads
export interface Notice {
  id: string;
  type: NoticeType;
  authorName: string;
  authorRole: string;
  authorAvatar?: string;
  authorDepartment?: string;
  authorDesignation?: string;
  createdAt: string;
  expiresAt?: string;
  en: {
    title: string;
    content: string;
  };
  ur: {
    title: string;
    content: string;
  };
}
