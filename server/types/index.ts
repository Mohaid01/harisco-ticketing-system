import type { Request, Response } from 'express';

import { IncomingMessage } from 'http';

type UserRoles =
  | 'it'
  | 'employee'
  | 'manager'
  | 'executive'
  | 'factory_employee'
  | 'factory_it'
  | 'factory_manager'
  | 'external'
  | 'field_user'
  | 'non_hq_user';

type TicketTypes = 'hardware' | 'software' | 'maintenance' | 'upgrade' | 'installation' | 'email' | 'others';

type LeaveCategories = 'annual' | 'casual' | 'medical';

type ApplicationStatus = 'pending' | 'approved' | 'rejected';

export interface DbUser {
  id: string;
  name: string;
  email: string;
  username: string;
  role: UserRoles;
  avatar?: string;
  passwordHash: string;
  needsPasswordReset: number;
  isDepartmentHead: number;
  loginEnabled: number;
  department: string | null;
  designation: string | null;
  casualLeaves?: number;
  annualLeaves?: number;
  medicalLeaves?: number;
  defaultShift?: string;
  is_active?: number;
  offboarded_at?: string;
  offboarded_by?: string;
  offboard_reason?: string;
}

export type RequestWithId = Request & { requestId: string };

export interface AuthRequest extends Request {
  user?: DbUser;
}

// Generic type for requests with typed body
export interface ApiRequest<T> extends Request {
  body: T;
}

// Generic type for authenticated requests with typed body
export interface ApiAuthRequest<T> extends AuthRequest {
  body: T;
}

export type ApiResponse<T> = Response<T | ApiErrorResponse>;

export interface ExtendedWebSocket extends WebSocket {
  upgrade?: {
    request?: IncomingMessage;
  };
}

export interface DbTicket {
  id: string;
  title: string;
  description: string;
  type: TicketTypes;
  status: string;
  justification: string;
  createdAt: string;
  updatedAt: string;
  reporterId: string;
  reporterName: string;
  reporterEmail: string;
  assigneeId: string | null;
  assigneeName: string | null;
  quotation: number | null;
  asset_id: string | null;
  closure_reason: string | null;
}

export interface DbComment {
  id: string;
  ticketId: string;
  authorId: string;
  authorName: string;
  authorRole: string;
  avatar: string;
  content: string;
  createdAt: string;
}

export interface DbActivityLog {
  id: string;
  ticketId: string;
  action: string;
  timestamp: string;
  performedByName: string;
  performedByRole: string;
}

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

export interface DbInventory {
  id: string;
  company: string;
  entity: InventoryEntity | null;
  category: InventoryCategory;
  details: string;
  device_id: string;
  sn_mac_address: string;
  status: InventoryStatus;
  assigned_user_id: string | null;
  assigned_user_name: string | null;
  assignment_scope: 'user' | 'entity' | null;
  location: string | null;
  attachment: string | null;
  disposal_type: 'salvage' | 'sell' | null;
  disposed_at: string | null;
  stockNodeId?: string;
  updated_at: string;
  created_at: string;
}

export interface CreateInventoryRequestBody {
  company: string;
  entity: InventoryEntity | null;
  category: InventoryCategory;
  details: string;
  device_id: string;
  sn_mac_address: string;
  assigned_user_id?: string | null;
  assignment_scope?: 'user' | 'entity' | null;
  location?: string | null;
  attachment?: string | null;
}

export interface UpdateInventoryRequestBody {
  company?: string;
  entity?: InventoryEntity | null;
  category?: InventoryCategory;
  details?: string;
  device_id?: string;
  sn_mac_address?: string;
  status?: InventoryStatus;
  assigned_user_id?: string | null;
  assignment_scope?: 'user' | 'entity' | null;
  location?: string | null;
  attachment?: string | null;
}

export interface InventoryResponse {
  id: string;
  company: string;
  entity: InventoryEntity | null;
  category: InventoryCategory;
  details: string;
  device_id: string;
  sn_mac_address: string;
  status: InventoryStatus;
  assigned_user_id: string | null;
  assigned_user_name: string | null;
  assignment_scope: 'user' | 'entity' | null;
  location: string | null;
  attachment: string | null;
  disposal_type: 'salvage' | 'sell' | null;
  disposed_at: string | null;
  stockNodeId?: string;
  updated_at: string;
  created_at: string;
}

export type InventoriesResponse = InventoryResponse[];

// Asset Timeline Types
export type AssetTimelineNodeType = 'Stock' | 'Assign' | 'Rotate' | 'Un-Assign' | 'Repair/Maintenance';

export interface DbAssetTimelineNode {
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
  to_entity?: string | null;
  to_location?: string | null;
  assignment_scope?: 'user' | 'entity' | null;
  ticket_id?: string | null;
  ticket_category?: string | null;
  performed_by_id: string;
  performed_by_name: string;
  created_at: string;
}

export interface DbAssetTimelineImage {
  id: string;
  node_id: string;
  asset_id: string;
  file_name: string;
  file_path: string;
  mime_type: string;
  file_size: number;
  uploaded_by_id: string;
  uploaded_by_name: string;
  uploaded_at: string;
}

export interface AssetTimelineImageResponse extends DbAssetTimelineImage {
  file_url?: string;
}

export interface AssetTimelineNodeResponse extends DbAssetTimelineNode {
  images: AssetTimelineImageResponse[];
}

export interface AssetTimelineResponse {
  asset: DbInventory;
  nodes: AssetTimelineNodeResponse[];
  linkedTickets: TicketResponse[];
}

export interface CreateAssetTimelineNodeRequestBody {
  asset_id: string;
  node_type: AssetTimelineNodeType;
  title: string;
  notes?: string | null;
  from_user_id?: string | null;
  from_user_name?: string | null;
  from_location?: string | null;
  to_user_id?: string | null;
  to_user_name?: string | null;
  to_entity?: string | null;
  to_location?: string | null;
  assignment_scope?: 'user' | 'entity' | null;
  ticket_id?: string | null;
  ticket_category?: string | null;
  performed_by_id: string;
  performed_by_name: string;
  created_at?: string;
}

export interface TicketTaggedUser {
  id: number;
  ticketId: string;
  userId: string;
  userName: string;
  userUsername?: string | null;
}

export interface TicketTaggedUserRequestBody {
  ticket_id: string;
  user_id: string;
  user_name: string;
  user_username?: string | null;
}

export type TicketClosureStatus = 'resolved' | 'rejected' | 'no_action_needed';

export interface AssignInventoryRequestBody {
  userId: string;
}

export interface AssignInventoryResponse {
  success: boolean;
  id: string;
  status: InventoryStatus;
  assigned_user_id: string | null;
  assigned_user_name: string | null;
  updated_at: string;
}

export interface DbNotice {
  id: string;
  type: string;
  authorName: string;
  authorRole: string;
  createdAt: string;
  expiresAt: string | null;
  enTitle: string;
  enContent: string;
  urTitle: string;
  urContent: string;
}

export interface AttendanceLog {
  id: number;
  name: string;
  userId: string;
  ioTime: string;
  method: string;
  status: string;
  timestamp: string;
}

export interface LeaveApplication {
  id: string;
  userId: string;
  userName: string;
  category: LeaveCategories;
  startDate: string;
  endDate: string;
  reason: string;
  attachment?: string | null;
  status: ApplicationStatus;
  appliedAt: string;
}

export interface SiteDutyApplication {
  id: string;
  userId: string;
  userName: string;
  siteName: string;
  reason: string;
  startDate: string;
  endDate: string;
  status: ApplicationStatus;
  appliedAt: string;
}

export interface Holiday {
  date: string;
  name: string;
}

export interface LoginRequestBody {
  username: string;
  password: string;
}

export interface ResetPasswordRequestBody {
  password: string;
}

export interface ChangePasswordRequestBody {
  oldPassword: string;
  newPassword: string;
}

export interface LoginUserResponse {
  id: string;
  name: string;
  email: string;
  username: string;
  role: UserRoles;
  avatar?: string;
  designation?: string | null;
  loginEnabled: number;
  needsPasswordReset: number;
  department?: string | null;
  isDepartmentHead?: number;
  casualLeaves?: number | null;
  annualLeaves?: number | null;
  medicalLeaves?: number | null;
}

export interface LoginResponse {
  token: string;
  user: LoginUserResponse;
}

export interface MeResponse {
  user: DbUser;
}

export interface ResetPasswordUserResponse {
  id: string;
  name: string;
  email: string;
  username: string;
  role: UserRoles;
  avatar?: string;
  needsPasswordReset: number;
}

export interface ResetPasswordResponse {
  token: string;
  user: ResetPasswordUserResponse;
}

export interface ChangePasswordResponse {
  message: string;
}

export interface ApiErrorResponse {
  error: string;
}

export interface ActivityLogWithTicket extends DbActivityLog {
  ticketTitle: string;
}

export type ActivityLogsResponse = ActivityLogWithTicket[];

export interface DbAdminTicket {
  id: string;
  description: string;
  category: string;
  status: string;
  previousStatus?: string | null;
  createdAt: string;
  updatedAt: string;
  reporterId: string;
  reporterName: string;
  reporterEmail: string;
  executiveId?: string | null;
  executiveName?: string | null;
}

export interface DbAdminComment {
  id: string;
  ticketId: string;
  authorId: string;
  authorName: string;
  authorRole: string;
  content: string;
  createdAt: string;
}

export interface DbAdminActivityLog {
  id: string;
  ticketId: string;
  action: string;
  timestamp: string;
  performedByName: string;
  performedByRole: string;
}

export interface CreateAdminTicketRequestBody {
  description: string;
  category: string;
}

export interface UpdateAdminTicketStatusRequestBody {
  status: string;
  actionMessage: string;
  executiveId?: string;
  executiveName?: string;
}

export interface AddAdminCommentRequestBody {
  content: string;
}

export interface UpdateAdminTicketRequestBody {
  description: string;
  category: string;
}

export interface AdminTicketComment {
  id: string;
  ticketId: string;
  authorId: string;
  authorName: string;
  authorRole: string;
  content: string;
  createdAt: string;
}

export interface AdminTicketActivityLog {
  id: string;
  ticketId: string;
  action: string;
  timestamp: string;
  performedByName: string;
  performedByRole: string;
}

export interface AdminTicketResponse {
  id: string;
  description: string;
  category: string;
  status: string;
  previousStatus?: string | null;
  createdAt: string;
  updatedAt: string;
  reporterId: string;
  reporterName: string;
  reporterEmail: string;
  executiveId?: string | null;
  executiveName?: string | null;
  comments: AdminTicketComment[];
  activityLogs: AdminTicketActivityLog[];
}

export type AdminTicketsResponse = AdminTicketResponse[];

export interface CreateAdminTicketResponse {
  id: string;
  description: string;
  category: string;
  status: string;
  createdAt: string;
  updatedAt: string;
  reporterId: string;
  reporterName: string;
  reporterEmail: string;
  comments: AdminTicketComment[];
  activityLogs: AdminTicketActivityLog[];
}

export interface UpdateAdminTicketStatusResponse {
  success: boolean;
  status: string;
  previousStatus?: string | null;
  updatedAt: string;
  executiveId?: string;
  executiveName?: string;
  newLog?: AdminTicketActivityLog;
}

export interface RevertAdminTicketStatusResponse {
  success: boolean;
  status: string;
  previousStatus?: string | null;
  updatedAt: string;
  newLog?: AdminTicketActivityLog;
}

export interface AddAdminCommentResponse {
  id: string;
  ticketId: string;
  authorId: string;
  authorName: string;
  authorRole: string;
  content: string;
  createdAt: string;
}

export interface DeleteAdminTicketResponse {
  success: boolean;
  message: string;
}

export interface UpdateAdminTicketResponse {
  success: boolean;
  updatedAt: string;
  newLog?: AdminTicketActivityLog;
}

export interface AddManualAttendanceRequestBody {
  userId: string;
  date: string;
  time: string;
  status: string;
}

export interface AddManualAttendanceResponse {
  success: boolean;
}

export interface ClearAttendanceResponse {
  success: boolean;
  message: string;
}

export interface DeleteAttendanceLogResponse {
  success: boolean;
}

export interface HealthMemoryUsage {
  rss: string;
  heapUsed: string;
}

export interface HealthResponse {
  status: 'healthy' | 'unhealthy';
  timestamp: string;
  uptime?: string;
  memoryUsage?: HealthMemoryUsage;
  error?: string;
}

export type AttendanceLogsResponse = AttendanceLog[];

export interface CreateHolidayRequestBody {
  date: string;
  name: string;
}

export interface HolidayResponse {
  date: string;
  name: string;
}

export type HolidaysResponse = HolidayResponse[];

export interface CreateHolidayResponse {
  success: boolean;
}

export interface DeleteHolidayResponse {
  success: boolean;
}

export interface CreateLeaveRequestBody {
  category: LeaveCategories;
  startDate: string;
  endDate: string;
  reason: string;
  attachment?: string | null;
}

export interface UpdateLeaveStatusRequestBody {
  status: ApplicationStatus;
}

export interface LeaveApplicationWithUserCode extends LeaveApplication {
  userCode: string;
}

export type LeavesResponse = LeaveApplicationWithUserCode[];

export interface CreateLeaveResponse {
  success: boolean;
  id: string;
}

export interface UpdateLeaveStatusResponse {
  success: boolean;
}

export interface NoticeContent {
  title: string;
  content: string;
}

export interface NoticeAuthor {
  name: string;
  avatar: string;
  department: string;
  designation: string;
}

export interface NoticeResponse {
  id: string;
  type: string;
  authorName: string;
  authorRole: string;
  authorAvatar: string;
  authorDepartment: string;
  authorDesignation: string;
  createdAt: string;
  expiresAt: string | null;
  en: NoticeContent;
  ur: NoticeContent;
}

export type NoticesResponse = NoticeResponse[];

export interface CreateNoticeRequestBody {
  type: string;
  en: NoticeContent;
  ur: NoticeContent;
  expiresAt?: string | null;
}

export interface UpdateNoticeRequestBody {
  type: string;
  en: NoticeContent;
  ur: NoticeContent;
  expiresAt?: string | null;
}

export interface CreateNoticeResponse {
  id: string;
  type: string;
  authorName: string;
  authorRole: string;
  createdAt: string;
  expiresAt: string | null;
  en: NoticeContent;
  ur: NoticeContent;
}

export interface UpdateNoticeResponse {
  message: string;
}

export interface DeleteNoticeResponse {
  message: string;
}

export interface CreateSiteDutyRequestBody {
  siteName: string;
  reason: string;
  startDate: string;
  endDate: string;
}

export interface UpdateSiteDutyStatusRequestBody {
  status: ApplicationStatus;
}

export interface SiteDutyApplicationWithUserCode extends SiteDutyApplication {
  userCode: string;
}

export type SiteDutiesResponse = SiteDutyApplicationWithUserCode[];

export interface CreateSiteDutyResponse {
  success: boolean;
  id: string;
}

export interface UpdateSiteDutyStatusResponse {
  success: boolean;
}

export interface CreateUserRequestBody {
  name: string;
  email?: string;
  username: string;
  role: UserRoles;
  password?: string;
  avatar?: string;
  department?: string | null;
  designation?: string | null;
  isDepartmentHead?: number | boolean;
  loginEnabled?: number | boolean;
  shift?: string;
}

export interface UpdateUserRequestBody {
  name: string;
  email?: string;
  department?: string | null;
  designation?: string | null;
  role: string;
  avatar?: string;
  isDepartmentHead?: number | boolean;
  loginEnabled?: number | boolean;
  shift?: string;
}

export interface ResetUserPasswordRequestBody {
  newPassword: string;
}

export type UsersResponse = DbUser[];

export interface CreateUserResponse {
  id: string;
  name: string;
  email: string | null;
  username: string;
  role: UserRoles;
  avatar?: string;
  department?: string | null;
  designation?: string | null;
  isDepartmentHead: number;
  loginEnabled: number;
  shift?: string;
}

export interface UpdateUserResponse {
  id: string;
  name: string;
  email: string | null;
  department: string | null;
  designation: string | null;
  role: string | null;
  avatar?: string;
  isDepartmentHead: number;
  loginEnabled: number;
  shift?: string;
}

export interface ResetUserPasswordResponse {
  message: string;
}

export interface DeleteUserResponse {
  message: string;
}

export interface OffboardUserRequestBody {
  reason: string;
  offboarded_at: string;
}

export interface OffboardUserResponse {
  message: string;
}

export interface CreateTicketRequestBody {
  description: string;
  type: string;
  justification: string;
}

export interface UpdateTicketStatusRequestBody {
  status: string;
  actionMessage: string;
  quotation?: number | null;
}

export interface UpdateTicketRequestBody {
  description: string;
  type: string;
  justification?: string;
}

export interface AssignTicketRequestBody {
  assigneeId: string;
  assigneeName: string;
}

export interface AddTicketCommentRequestBody {
  content: string;
}

export interface TicketResponse {
  id: string;
  title: string;
  description: string;
  type: string;
  status: string;
  justification: string;
  createdAt: string;
  updatedAt: string;
  reporterId: string;
  reporterName: string;
  reporterEmail: string;
  assigneeId: string | null;
  assigneeName: string | null;
  quotation: number | null;
  asset_id: string | null;
  closure_reason: string | null;
  comments: DbComment[];
  activityLogs: DbActivityLog[];
  taggedUsers?: TicketTaggedUser[];
}

export type TicketsResponse = TicketResponse[];

export interface CreateTicketResponse {
  id: string;
  title: string;
  description: string;
  type: string;
  status: string;
  justification: string;
  createdAt: string;
  updatedAt: string;
  reporterId: string;
  reporterName: string;
  reporterEmail: string;
  assigneeId: string | null;
  assigneeName: string | null;
  comments: DbComment[];
  activityLogs: DbActivityLog[];
  asset_id?: string | null;
  closure_reason?: string | null;
  taggedUsers?: TicketTaggedUser[];
}

export interface UpdateTicketStatusResponse {
  success: boolean;
  status: string;
  updatedAt: string;
  quotation: number | null;
  newLog: DbActivityLog;
}

export interface UpdateTicketResponse {
  success: boolean;
  updatedAt: string;
  newLog: DbActivityLog;
}

export interface DeleteTicketResponse {
  success: boolean;
  message: string;
}

export interface AssignTicketResponse {
  success: boolean;
  assigneeId: string;
  assigneeName: string;
  status: string;
  updatedAt: string;
  newLog: DbActivityLog;
}

export interface AddTicketCommentResponse {
  id: string;
  ticketId: string;
  authorId: string;
  authorName: string;
  authorRole: string;
  avatar: string;
  content: string;
  createdAt: string;
}

export interface CreateFactoryUserRequestBody {
  name: string;
  email?: string;
  username: string;
  role: UserRoles;
  password?: string;
  avatar?: string;
  department?: string | null;
  designation?: string | null;
  isDepartmentHead?: number | boolean;
  loginEnabled?: number | boolean;
  defaultShift?: string;
}

export interface UpdateFactoryUserRequestBody {
  name: string;
  email?: string;
  department?: string | null;
  designation?: string | null;
  avatar?: string;
  isDepartmentHead?: number | boolean;
  loginEnabled?: number | boolean;
  defaultShift?: string;
}

export interface ResetFactoryUserPasswordRequestBody {
  newPassword: string;
}

export type FactoryUsersResponse = DbUser[];

export interface CreateFactoryUserResponse {
  id: string;
  name: string;
  email: string | null;
  username: string;
  role: UserRoles;
  avatar?: string;
  department?: string | null;
  designation?: string | null;
  isDepartmentHead: number;
  loginEnabled: number;
  defaultShift: string;
}

export interface UpdateFactoryUserResponse {
  id: string;
  name: string;
  email: string | null;
  department: string | null;
  designation: string | null;
  avatar?: string;
  isDepartmentHead: number;
  loginEnabled: number;
  defaultShift: string;
}

export interface ResetFactoryUserPasswordResponse {
  message: string;
}

export interface DeleteFactoryUserResponse {
  message: string;
}

// External User Types
export interface CreateExternalUserRequestBody {
  username: string;
  password: string;
}

export interface UpdateExternalUserRequestBody {
  username: string;
  password?: string;
}

export type ExternalUsersResponse = DbUser[];

export interface CreateExternalUserResponse {
  id: string;
  name: string;
  email: string | null;
  username: string;
  role: UserRoles;
  avatar?: string;
  department?: string | null;
  designation?: string | null;
  isDepartmentHead: number;
  loginEnabled: number;
}

export interface UpdateExternalUserResponse {
  id: string;
  username: string;
}

export interface DeleteExternalUserResponse {
  message: string;
}

export interface ResetExternalUserPasswordRequestBody {
  newPassword: string;
}

export interface ResetExternalUserPasswordResponse {
  message: string;
}

// Field User Types
export interface CreateFieldUserRequestBody {
  username: string;
  password: string;
  name: string;
  email: string;
  avatar?: string;
  department?: string;
  designation?: string;
  active: boolean;
}

export interface UpdateFieldUserRequestBody {
  name: string;
  email: string | null;
  username?: string;
  password?: string;
  avatar?: string;
  department?: string | null;
  designation?: string | null;
  active?: boolean;
}

export type FieldUsersResponse = DbUser[];

export interface CreateFieldUserResponse {
  id: string;
  name: string;
  email: string | null;
  username: string;
  role: UserRoles;
  avatar?: string;
  department?: string | null;
  designation?: string | null;
  isDepartmentHead: number;
  loginEnabled: number;
}

export interface UpdateFieldUserResponse {
  id: string;
  name: string;
  email: string | null;
  username: string;
  role: UserRoles;
  avatar?: string;
  department?: string | null;
  designation?: string | null;
  isDepartmentHead: number;
  loginEnabled: number;
}

export interface DeleteFieldUserResponse {
  message: string;
}

export interface ResetFieldUserPasswordRequestBody {
  newPassword: string;
}

export interface ResetFieldUserPasswordResponse {
  message: string;
}

// Non HQ User Types
export interface CreateNonHqUserRequestBody {
  username: string;
  password: string;
  name: string;
  email: string;
  avatar?: string;
  department?: string;
  designation?: string;
  isDepartmentHead?: boolean;
  loginEnabled?: boolean;
  defaultShift?: string;
  active: boolean;
}

export interface UpdateNonHqUserRequestBody {
  name: string;
  email: string | null;
  username?: string;
  password?: string;
  avatar?: string;
  department?: string | null;
  designation?: string | null;
  isDepartmentHead?: boolean;
  loginEnabled?: boolean;
  defaultShift?: string;
  active?: boolean;
}

export type NonHqUsersResponse = DbUser[];

export interface CreateNonHqUserResponse {
  id: string;
  name: string;
  email: string | null;
  username: string;
  role: UserRoles;
  avatar?: string;
  department?: string | null;
  designation?: string | null;
  isDepartmentHead: number;
  loginEnabled: number;
}

export interface UpdateNonHqUserResponse {
  id: string;
  name: string;
  email: string | null;
  username: string;
  role: UserRoles;
  avatar?: string;
  department?: string | null;
  designation?: string | null;
  isDepartmentHead: number;
  loginEnabled: number;
}

export interface DeleteNonHqUserResponse {
  message: string;
}

export interface ResetNonHqUserPasswordRequestBody {
  newPassword: string;
}

export interface ResetNonHqUserPasswordResponse {
  message: string;
}

export interface AddFactoryManualAttendanceRequestBody {
  userId: string;
  date: string;
  time: string;
  status: string;
}

export interface AddFactoryManualAttendanceResponse {
  success: boolean;
}

export interface ClearFactoryAttendanceResponse {
  success: boolean;
  message: string;
}

export interface DeleteFactoryAttendanceLogResponse {
  success: boolean;
}

export type FactoryAttendanceLogsResponse = AttendanceLog[];

// Screen Override Types
export interface ScreenOverride {
  id: number;
  screen_name: string;
  user_id: string;
  granted_by: string;
  granted_at: string;
}

export interface GrantScreenAccessRequestBody {
  userIds: string[];
}

export interface ScreenOverrideResponse extends ScreenOverride {
  user_name?: string;
  user_avatar?: string;
  user_role?: string;
}

export type ScreenOverridesResponse = ScreenOverrideResponse[];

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

export interface DbHSETicket {
  id: string;
  description: string;
  category: string;
  status: string;
  justification: string;
  createdAt: string;
  updatedAt: string;
  reporterId: string;
  reporterName: string;
  reporterEmail: string;
  assigneeId: string | null;
  assigneeName: string | null;
  executiveId: string | null;
  executiveName: string | null;
  previousStatus: string | null;
}

export interface DbHSEComment {
  id: string;
  ticketId: string;
  authorId: string;
  authorName: string;
  authorRole: string;
  content: string;
  createdAt: string;
}

export interface DbHSEActivityLog {
  id: string;
  ticketId: string;
  action: string;
  timestamp: string;
  performedByName: string;
  performedByRole: string;
}

export interface CreateHSETicketRequestBody {
  description: string;
  category: string;
  justification?: string;
}

export interface UpdateHSEStatusRequestBody {
  status: string;
  actionMessage: string;
  executiveId?: string;
  executiveName?: string;
  assigneeId?: string;
  assigneeName?: string;
  quotation?: number | null;
}

export interface AddHSECommentRequestBody {
  content: string;
}

export interface AssignHSETicketRequestBody {
  assigneeId: string;
  assigneeName: string;
}

export interface AssignHSETicketResponse {
  success: boolean;
  assigneeId: string;
  assigneeName: string;
  status: string;
  updatedAt: string;
  newLog: DbHSEActivityLog;
}

export interface RevertHSEStatusRequestBody {
  actionMessage: string;
}

export interface HSETicketResponse {
  id: string;
  description: string;
  category: string;
  status: string;
  justification: string;
  createdAt: string;
  updatedAt: string;
  reporterId: string;
  reporterName: string;
  reporterEmail: string;
  assigneeId: string | null;
  assigneeName: string | null;
  executiveId: string | null;
  executiveName: string | null;
  previousStatus: string | null;
  comments: DbHSEComment[];
  activityLogs: DbHSEActivityLog[];
}

export type HSETicketsResponse = HSETicketResponse[];

export interface CreateHSETicketResponse {
  id: string;
  description: string;
  category: string;
  status: string;
  justification: string;
  createdAt: string;
  updatedAt: string;
  reporterId: string;
  reporterName: string;
  reporterEmail: string;
  assigneeId: string | null;
  assigneeName: string | null;
  executiveId: string | null;
  executiveName: string | null;
  previousStatus: string | null;
  comments: DbHSEComment[];
  activityLogs: DbHSEActivityLog[];
}

export interface UpdateHSEStatusResponse {
  success: boolean;
  status: string;
  previousStatus: string | null;
  updatedAt: string;
  executiveId: string | null;
  executiveName: string | null;
  newLog: DbHSEActivityLog;
}

export interface AddHSECommentResponse {
  id: string;
  ticketId: string;
  authorId: string;
  authorName: string;
  authorRole: string;
  content: string;
  createdAt: string;
}

export interface DeleteHSETicketResponse {
  success: boolean;
  message: string;
}

export interface RevertHSEStatusResponse {
  success: boolean;
  status: string;
  previousStatus: string | null;
  updatedAt: string;
  newLog: DbHSEActivityLog;
}

// Document Version Types
export interface DocumentVersion {
  id: string;
  document_id: string;
  revision: string;
  file_name: string;
  file_path: string;
  file_size: number;
  uploaded_by: string;
  uploaded_at: string;
  note: string | null;
}

export type DocumentVersionsResponse = DocumentVersion[];

export interface UploadDocumentVersionRequestBody {
  revision: string;
  note?: string;
  // Optional sign-off data captured at the time of this revision
  prepared_by_name?: string | null;
  checked_by_name?: string | null;
  approved_by_name?: string | null;
  prepared_by_date?: string | null;
  checked_by_date?: string | null;
  approved_by_date?: string | null;
}

export interface UploadDocumentVersionResponse {
  success: boolean;
  id: string;
  document_id: string;
  revision: string;
  file_name: string;
  file_path: string;
  file_size: number;
  uploaded_by: string;
  uploaded_at: string;
  newLog?: any;
}
