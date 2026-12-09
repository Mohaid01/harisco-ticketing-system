import type {
  AdminTicketCategory,
  AdminTicketStatus,
  AppUser,
  AssetTimelineNodeType,
  InventoryCategory,
  InventoryEntity,
  InventoryStatus,
  HSECategory,
  HSEStatus,
  TicketStatus,
  TicketType,
  UserRole,
} from './types';

// Brand Configuration
export const PRIMARY_COLOR = '#0e529b';
export const APP_TITLE = 'Haris & Co Integrated Management System';
export const EMPLOYEE_ID_PREFIX = 'HC-';

export const ROLE_LABELS: Record<UserRole, string> = {
  it: 'IT Administrator',
  employee: 'Employee',
  manager: 'Manager',
  executive: 'Executive',
  factory_employee: 'Employee',
  factory_it: 'IT Administrator',
  factory_manager: 'Manager',
  external: 'External User',
  non_hq_user: 'Non HQ User',
  field_user: 'Field User',
};

export const TICKET_TYPE_LABELS: Record<TicketType, string> = {
  hardware: 'Hardware Issue',
  software: 'Software Issue',
  email: 'Email',
  others: 'Others',
  maintenance: 'Maintenance',
  installation: 'Installation',
  upgrade: 'System Upgrade',
};

export const TICKET_TYPE_OPTIONS = [
  { value: 'hardware' as TicketType, label: 'Hardware Issue' },
  { value: 'software' as TicketType, label: 'Software Issue' },
  { value: 'email' as TicketType, label: 'Email' },
  { value: 'maintenance' as TicketType, label: 'Maintenance' },
  { value: 'installation' as TicketType, label: 'Installation' },
  { value: 'upgrade' as TicketType, label: 'System Upgrade' },
  { value: 'others' as TicketType, label: 'Others' },
];

export const ADMIN_TICKET_CATEGORY_LABELS: Record<AdminTicketCategory, string> = {
  staff_issue: 'Staff Issue',
  security: 'Security',
  maintenance: 'Maintenance',
  cleaning_decoration: 'Cleaning/Decoration',
  mess_canteen: 'Mess/Canteen',
  travelling: 'Travelling',
  stationery_courier: 'Stationery/Courier',
};

export const ADMIN_TICKET_CATEGORY_OPTIONS = [
  { value: 'staff_issue' as AdminTicketCategory, label: 'Staff Issue' },
  { value: 'security' as AdminTicketCategory, label: 'Security' },
  { value: 'maintenance' as AdminTicketCategory, label: 'Maintenance' },
  {
    value: 'cleaning_decoration' as AdminTicketCategory,
    label: 'Cleaning/Decoration',
  },
  { value: 'mess_canteen' as AdminTicketCategory, label: 'Mess/Canteen' },
  { value: 'travelling' as AdminTicketCategory, label: 'Travelling' },
  {
    value: 'stationery_courier' as AdminTicketCategory,
    label: 'Stationery/Courier',
  },
];

export const ADMIN_TICKET_STATUS_LABELS: Record<AdminTicketStatus, string> = {
  awaiting_admin_manager: 'Awaiting Admin Manager',
  awaiting_materials: 'Awaiting Materials',
  awaiting_technician: 'Awaiting Technician',
  awaiting_executive: 'Awaiting Executive',
  resolved: 'Resolved',
  rejected: 'Rejected',
};

export const ADMIN_TICKET_STATUS_OPTIONS = [
  {
    value: 'awaiting_admin_manager' as AdminTicketStatus,
    label: 'Awaiting Admin Manager',
    color: '#f59e0b',
    bg: 'rgba(245, 158, 11, 0.12)',
  },
  {
    value: 'awaiting_materials' as AdminTicketStatus,
    label: 'Awaiting Materials',
    color: '#a855f7',
    bg: 'rgba(168, 85, 247, 0.12)',
  },
  {
    value: 'awaiting_technician' as AdminTicketStatus,
    label: 'Awaiting Technician',
    color: '#06b6d4',
    bg: 'rgba(6, 182, 212, 0.12)',
  },
  {
    value: 'awaiting_executive' as AdminTicketStatus,
    label: 'Awaiting Executive',
    color: '#ec4899',
    bg: 'rgba(236, 72, 153, 0.12)',
  },
  {
    value: 'resolved' as AdminTicketStatus,
    label: 'Resolved',
    color: '#10b981',
    bg: 'rgba(16, 185, 129, 0.12)',
  },
  {
    value: 'rejected' as AdminTicketStatus,
    label: 'Rejected',
    color: '#ef4444',
    bg: 'rgba(239, 68, 68, 0.12)',
  },
];

export const STATUS_LABELS: Record<TicketStatus, string> = {
  open: 'Open / Unassigned',
  awaiting_it_approval: 'In Progress',
  awaiting_manager_approval: 'Awaiting Manager Approval',
  awaiting_handover: 'Awaiting Handover',
  resolved: 'Resolved',
  rejected: 'Rejected',
  no_action_needed: 'No Action Needed',
  closed: 'Resolved',
};

export const STATUS_OPTIONS = [
  {
    value: 'open' as TicketStatus,
    label: 'Open',
    color: '#0e529b',
    bg: 'rgba(14, 82, 155, 0.12)',
  },
  {
    value: 'awaiting_it_approval' as TicketStatus,
    label: 'In Progress',
    color: '#f59e0b',
    bg: 'rgba(245, 158, 11, 0.12)',
  },
  {
    value: 'awaiting_manager_approval' as TicketStatus,
    label: 'Awaiting Manager Approval',
    color: '#a855f7',
    bg: 'rgba(168, 85, 247, 0.12)',
  },
  {
    value: 'awaiting_handover' as TicketStatus,
    label: 'Awaiting Handover',
    color: '#06b6d4',
    bg: 'rgba(6, 182, 212, 0.12)',
  },
  {
    value: 'resolved' as TicketStatus,
    label: 'Resolved',
    color: '#10b981',
    bg: 'rgba(16, 185, 129, 0.12)',
  },
  {
    value: 'rejected' as TicketStatus,
    label: 'Rejected',
    color: '#ef4444',
    bg: 'rgba(239, 68, 68, 0.12)',
  },
  {
    value: 'no_action_needed' as TicketStatus,
    label: 'No Action Needed',
    color: '#eab308',
    bg: 'rgba(234, 179, 8, 0.12)',
  },
];

export const CLOSED_TICKET_STATUSES: TicketStatus[] = ['resolved', 'rejected', 'no_action_needed', 'closed'];

export const ASSET_TIMELINE_NODE_META: Record<
  AssetTimelineNodeType,
  { label: string; color: string; bg: string; border: string }
> = {
  Stock: {
    label: 'Stock',
    color: '#64748b',
    bg: 'rgba(100, 116, 139, 0.14)',
    border: 'rgba(100, 116, 139, 0.35)',
  },
  Assign: {
    label: 'Assign',
    color: '#3b82f6',
    bg: 'rgba(14, 82, 155, 0.18)',
    border: 'rgba(59, 130, 246, 0.4)',
  },
  Rotate: {
    label: 'Rotate',
    color: '#06b6d4',
    bg: 'rgba(6, 182, 212, 0.14)',
    border: 'rgba(6, 182, 212, 0.38)',
  },
  'Un-Assign': {
    label: 'Un-Assign',
    color: '#a855f7',
    bg: 'rgba(168, 85, 247, 0.14)',
    border: 'rgba(168, 85, 247, 0.38)',
  },
  'Repair/Maintenance': {
    label: 'Repair / Maintenance',
    color: '#f59e0b',
    bg: 'rgba(245, 158, 11, 0.14)',
    border: 'rgba(245, 158, 11, 0.38)',
  },
};

export const INITIAL_USERS: AppUser[] = [
  {
    id: 'usr-1',
    name: 'Sarah Connor',
    email: 'sarah.c@harisco.com',
    role: 'it',
  },
  {
    id: 'usr-2',
    name: 'David Kim',
    email: 'david.k@harisco.com',
    role: 'it',
  },
  {
    id: 'usr-3',
    name: 'Robert Vance',
    email: 'robert.v@harisco.com',
    role: 'manager',
  },
  {
    id: 'usr-4',
    name: 'Elena Rostova',
    email: 'elena.r@harisco.com',
    role: 'manager',
  },
  {
    id: 'usr-5',
    name: 'John Miller',
    email: 'john.m@harisco.com',
    role: 'employee',
  },
  {
    id: 'usr-6',
    name: 'Diana Prince',
    email: 'diana.p@harisco.com',
    role: 'employee',
  },
  {
    id: 'usr-7',
    name: 'James Harrison',
    email: 'james.h@harisco.com',
    role: 'employee',
  },
];

// HSE Ticket Constants
export const HSE_CATEGORY_LABELS: Record<HSECategory, string> = {
  human_resource: 'Human Resource Requirement',
  hardware_equipment: 'Hardware Equipment Requirement',
  printed_material: 'Printed Material Requirement',
  electrical_hazard: 'Electrical Hazard',
  general_hse: 'General HSE Issue',
  fire_prevention: 'Fire Prevention',
  hse_audit: 'HSE Audit',
  ppe: 'PPEs',
  sop_issuance: 'Issuance of SOPs, Plans, Procedures, Formats & Reports',
  hse_presentation: 'HSE Presentation',
  third_party_cert: 'Third Party Certification',
  trainings: 'Trainings',
  environmental: 'Environmental',
  demos_drills: 'Demos and Drills',
};

export const HSE_CATEGORY_OPTIONS = [
  { value: 'human_resource' as HSECategory, label: 'Human Resource Requirement' },
  { value: 'hardware_equipment' as HSECategory, label: 'Hardware Equipment Requirement' },
  { value: 'printed_material' as HSECategory, label: 'Printed Material Requirement' },
  { value: 'electrical_hazard' as HSECategory, label: 'Electrical Hazard' },
  { value: 'general_hse' as HSECategory, label: 'General HSE Issue' },
  { value: 'fire_prevention' as HSECategory, label: 'Fire Prevention' },
  { value: 'hse_audit' as HSECategory, label: 'HSE Audit' },
  { value: 'ppe' as HSECategory, label: 'PPEs' },
  { value: 'sop_issuance' as HSECategory, label: 'Issuance of SOPs, Plans, Procedures, Formats & Reports' },
  { value: 'hse_presentation' as HSECategory, label: 'HSE Presentation' },
  { value: 'third_party_cert' as HSECategory, label: 'Third Party Certification' },
  { value: 'trainings' as HSECategory, label: 'Trainings' },
  { value: 'environmental' as HSECategory, label: 'Environmental' },
  { value: 'demos_drills' as HSECategory, label: 'Demos and Drills' },
];

export const HSE_STATUS_LABELS: Record<HSEStatus, string> = {
  open: 'Open',
  escalated: 'Escalated',
  in_progress: 'In Progress',
  rejected: 'Rejected',
  closed: 'Closed',
};

export const HSE_STATUS_OPTIONS = [
  {
    value: 'open' as HSEStatus,
    label: 'Open',
    color: '#0e529b',
    bg: 'rgba(14, 82, 155, 0.12)',
  },
  {
    value: 'escalated' as HSEStatus,
    label: 'Escalated',
    color: '#f59e0b',
    bg: 'rgba(245, 158, 11, 0.12)',
  },
  {
    value: 'in_progress' as HSEStatus,
    label: 'In Progress',
    color: '#06b6d4',
    bg: 'rgba(6, 182, 212, 0.12)',
  },
  {
    value: 'rejected' as HSEStatus,
    label: 'Rejected',
    color: '#ef4444',
    bg: 'rgba(239, 68, 68, 0.12)',
  },
  {
    value: 'closed' as HSEStatus,
    label: 'Closed',
    color: '#10b981',
    bg: 'rgba(16, 185, 129, 0.12)',
  },
];

// Inventory Status Constants
export const INVENTORY_STATUS_LABELS: Record<InventoryStatus, string> = {
  Stocked: 'Stocked',
  Assigned: 'Assigned',
  'Under Repair': 'Under Repair',
  Retired: 'Retired',
  Lost: 'Lost',
  Disposed: 'Disposed',
};

export const INVENTORY_STATUS_OPTIONS = [
  {
    value: 'Stocked' as InventoryStatus,
    label: 'Stocked',
    color: '#64748b',
    bg: 'rgba(100, 116, 139, 0.12)',
  },
  {
    value: 'Assigned' as InventoryStatus,
    label: 'Assigned',
    color: '#0e529b',
    bg: 'rgba(14, 82, 155, 0.12)',
  },
  {
    value: 'Under Repair' as InventoryStatus,
    label: 'Under Repair',
    color: '#f59e0b',
    bg: 'rgba(245, 158, 11, 0.12)',
  },
  {
    value: 'Retired' as InventoryStatus,
    label: 'Retired',
    color: '#ef4444',
    bg: 'rgba(239, 68, 68, 0.12)',
  },
  {
    value: 'Lost' as InventoryStatus,
    label: 'Lost',
    color: '#dc2626',
    bg: 'rgba(220, 38, 38, 0.12)',
  },
];

// Inventory Category Constants
export const INVENTORY_CATEGORY_LABELS: Record<InventoryCategory, string> = {
  Laptop: 'Laptop',
  Monitor: 'Monitor',
  Mouse: 'Mouse',
  Keyboard: 'Keyboard',
  Printer: 'Printer',
  Mobile: 'Mobile',
  AccessPoint: 'Access Point',
  Switch: 'Switch',
  Router: 'Router',
  IPPhones: 'IP Phones',
  DoorLocks: 'Door Locks',
  Charger: 'Charger',
};

export const INVENTORY_CATEGORY_OPTIONS = [
  { value: 'Laptop' as InventoryCategory, label: 'Laptop', color: '#0e529b', bg: 'rgba(14, 82, 155, 0.12)' },
  { value: 'Monitor' as InventoryCategory, label: 'Monitor', color: '#64748b', bg: 'rgba(100, 116, 139, 0.12)' },
  { value: 'Mouse' as InventoryCategory, label: 'Mouse', color: '#06b6d4', bg: 'rgba(6, 182, 212, 0.12)' },
  { value: 'Keyboard' as InventoryCategory, label: 'Keyboard', color: '#f59e0b', bg: 'rgba(245, 158, 11, 0.12)' },
  { value: 'Printer' as InventoryCategory, label: 'Printer', color: '#ef4444', bg: 'rgba(239, 68, 68, 0.12)' },
  { value: 'Mobile' as InventoryCategory, label: 'Mobile', color: '#10b981', bg: 'rgba(16, 185, 129, 0.12)' },
  {
    value: 'AccessPoint' as InventoryCategory,
    label: 'Access Point',
    color: '#7c3aed',
    bg: 'rgba(124, 58, 237, 0.12)',
  },
  { value: 'Switch' as InventoryCategory, label: 'Switch', color: '#f97316', bg: 'rgba(249, 115, 22, 0.12)' },
  { value: 'Router' as InventoryCategory, label: 'Router', color: '#059669', bg: 'rgba(5, 150, 105, 0.12)' },
  { value: 'IPPhones' as InventoryCategory, label: 'IP Phones', color: '#db2777', bg: 'rgba(219, 39, 119, 0.12)' },
  { value: 'DoorLocks' as InventoryCategory, label: 'Door Locks', color: '#84cc16', bg: 'rgba(132, 204, 22, 0.12)' },
  { value: 'Charger' as InventoryCategory, label: 'Charger', color: '#0ea5e9', bg: 'rgba(14, 165, 233, 0.12)' },
];

// Inventory Entity Constants
export const INVENTORY_ENTITY_LABELS: Record<InventoryEntity, string> = {
  HQ: 'HQ',
  Factory: 'Factory',
  External: 'External',
  Others: 'Others,',
};

export const INVENTORY_ENTITY_OPTIONS = [
  { value: 'HQ' as InventoryEntity, label: 'HQ', color: '#0e529b', bg: 'rgba(14, 82, 155, 0.12)' },
  { value: 'Factory' as InventoryEntity, label: 'Factory', color: '#64748b', bg: 'rgba(100, 116, 139, 0.12)' },
  { value: 'External' as InventoryEntity, label: 'External', color: '#06b6d4', bg: 'rgba(6, 182, 212, 0.12)' },
];
