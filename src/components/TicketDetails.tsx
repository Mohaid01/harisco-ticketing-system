import {
  ArrowLeft,
  Award,
  Ban,
  Calendar,
  CheckCircle2,
  FileText,
  HardDrive,
  MinusCircle,
  Send,
  ShieldAlert,
  Tag,
  User,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';

import type { AppUser, Inventory, TaggedUserRef, Ticket, TicketStatus, TicketType } from '../types';

import { CLOSED_TICKET_STATUSES, ROLE_LABELS, TICKET_TYPE_LABELS, TICKET_TYPE_OPTIONS } from '../constants';
import { MentionText } from './MentionText';
import { UserMentionTextarea } from './UserMentionTextarea';

export interface TicketStatusUpdateOptions {
  addToAssetTimeline?: boolean;
  assetId?: string | null;
  assetDeviceId?: string | null;
  closureReason?: string;
}

interface TicketDetailsProps {
  ticket: Ticket;
  currentUser: AppUser;
  users: AppUser[];
  itUsers: AppUser[];
  inventory?: Inventory[];
  onBack: () => void;
  onUpdateStatus: (
    ticketId: string,
    status: TicketStatus,
    actionMessage: string,
    quotation?: number,
    options?: TicketStatusUpdateOptions
  ) => void;
  onAssignTicket: (ticketId: string, assigneeId: string, assigneeName: string) => void;
  onAddComment: (ticketId: string, content: string) => void;
  onEditTicket?: (
    ticketId: string,
    data: {
      description: string;
      type: TicketType;
      justification: string;
      taggedUserIds?: string[];
      taggedUsers?: TaggedUserRef[];
      assetId?: string | null;
      assetDeviceId?: string | null;
    }
  ) => void;
  onDeleteTicket?: (ticketId: string) => void;
  onOpenAsset?: (assetId: string) => void;
}

export const TicketDetails: React.FC<TicketDetailsProps> = ({
  ticket,
  currentUser,
  users,
  itUsers,
  inventory = [],
  onBack,
  onUpdateStatus,
  onAssignTicket,
  onAddComment,
  onEditTicket,
  onDeleteTicket,
  onOpenAsset,
}) => {
  const [commentText, setCommentText] = useState('');
  const [quotationAmount, setQuotationAmount] = useState<string>('');

  const [isEditing, setIsEditing] = useState(false);
  const [editDescription, setEditDescription] = useState(ticket.description);
  const [editJustification, setEditJustification] = useState(ticket.justification);
  const [editType, setEditType] = useState(ticket.type);
  const [editTaggedUsers, setEditTaggedUsers] = useState<TaggedUserRef[]>(ticket.taggedUsers || []);
  const [editAssetId, setEditAssetId] = useState<string>(ticket.assetId || '');

  // Resolve / Closure Prompt modal state
  const [resolveModalOpen, setResolveModalOpen] = useState(false);
  const [addToTimeline, setAddToTimeline] = useState<boolean>(
    !!ticket.assetId || ticket.type === 'hardware' || ticket.type === 'maintenance'
  );
  const [resolveAssetId, setResolveAssetId] = useState<string>(ticket.assetId || '');
  const [resolveNote, setResolveNote] = useState<string>('Resolved by IT in-house');
  const [resolveError, setResolveError] = useState<string | null>(null);

  // Reject / No Action Needed modal state
  const [closureActionType, setClosureActionType] = useState<'rejected' | 'no_action_needed' | null>(null);
  const [closureReasonInput, setClosureReasonInput] = useState<string>('');
  const [closureError, setClosureError] = useState<string | null>(null);

  const isTerminalClosed = CLOSED_TICKET_STATUSES.includes(ticket.status);

  const taggableUsers = useMemo(() => {
    const active = users.filter((u) => u.is_active !== 0 && u.id !== currentUser.id);
    const isIT = currentUser.role === 'it';
    const isDeptHead = !!currentUser.isDepartmentHead && !!currentUser.department;

    if (!isIT && !isDeptHead) {
      return [];
    }

    if (isDeptHead && !isIT) {
      return active.filter((u) => u.department === currentUser.department);
    }
    return active;
  }, [users, currentUser]);

  const prioritizedAssets = useMemo(() => {
    const taggedIds = new Set((ticket.taggedUsers || []).map((t) => t.userId));
    return [...inventory].sort((a, b) => {
      const aMatch =
        a.assigned_user_id === ticket.reporterId || (a.assigned_user_id ? taggedIds.has(a.assigned_user_id) : false);
      const bMatch =
        b.assigned_user_id === ticket.reporterId || (b.assigned_user_id ? taggedIds.has(b.assigned_user_id) : false);
      if (aMatch !== bMatch) return aMatch ? -1 : 1;
      return a.device_id.localeCompare(b.device_id);
    });
  }, [inventory, ticket.reporterId, ticket.taggedUsers]);

  const linkedAsset = useMemo(
    () => (ticket.assetId ? inventory.find((a) => a.id === ticket.assetId) || null : null),
    [inventory, ticket.assetId]
  );

  // Submit comment
  const handleSubmitComment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentText.trim()) return;
    onAddComment(ticket.id, commentText);
    setCommentText('');
  };

  const getStatusBadge = (status: TicketStatus) => {
    switch (status) {
      case 'open':
        return (
          <span
            className="badge badge-progress"
            style={{
              backgroundColor: 'rgba(14, 82, 155, 0.12)',
              color: '#0e529b',
            }}
          >
            Open / Unassigned
          </span>
        );
      case 'awaiting_it_approval':
        return <span className="badge badge-it-app">In Progress</span>;
      case 'awaiting_manager_approval':
        return <span className="badge badge-m-app">Awaiting Manager</span>;
      case 'awaiting_handover':
        return <span className="badge badge-handover">Handover Ready</span>;
      case 'resolved':
      case 'closed':
        return <span className="badge badge-closed">Resolved</span>;
      case 'rejected':
        return <span className="badge badge-rejected">Rejected</span>;
      case 'no_action_needed':
        return <span className="badge badge-no-action">No Action Needed</span>;
    }
  };

  const getRoleLabel = (role: string) => {
    return ROLE_LABELS[role as keyof typeof ROLE_LABELS] || role;
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('en-US', {
      weekday: 'short',
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  // RBAC Action checks
  const isAssignedEngineer = currentUser.role === 'it' && ticket.assigneeId === currentUser.id;
  const canItApprove = isAssignedEngineer && ticket.status === 'awaiting_it_approval';

  const canManagerApprove = currentUser.role === 'manager' && ticket.status === 'awaiting_manager_approval';

  const canItClose = isAssignedEngineer && ticket.status === 'awaiting_it_approval';

  const handleOpenResolveModal = () => {
    setResolveError(null);
    setResolveAssetId(ticket.assetId || '');
    setAddToTimeline(!!ticket.assetId || ticket.type === 'hardware' || ticket.type === 'maintenance');
    setResolveNote('Resolved by IT in-house');
    setResolveModalOpen(true);
  };

  const handleConfirmResolve = (e: React.FormEvent) => {
    e.preventDefault();
    if (addToTimeline && !resolveAssetId) {
      setResolveError('Please select an Asset (Device ID) or choose "No" to resolve without adding a timeline node.');
      return;
    }
    const chosenAsset = resolveAssetId ? inventory.find((a) => a.id === resolveAssetId) : null;
    const message = resolveNote.trim() || 'Resolved by IT in-house';
    const actionMessage =
      addToTimeline && chosenAsset ? `${message} (Added Repair/Maintenance node to ${chosenAsset.device_id})` : message;

    onUpdateStatus(ticket.id, 'resolved', actionMessage, undefined, {
      addToAssetTimeline: addToTimeline,
      assetId: addToTimeline ? resolveAssetId : (ticket.assetId ?? null),
      assetDeviceId: addToTimeline && chosenAsset ? chosenAsset.device_id : (ticket.assetDeviceId ?? null),
      closureReason: message,
    });
    setResolveModalOpen(false);
  };

  const handleConfirmClosure = (e: React.FormEvent) => {
    e.preventDefault();
    if (!closureActionType) return;
    const trimmed = closureReasonInput.trim();
    if (closureActionType === 'rejected' && !trimmed) {
      setClosureError('Please enter a reason for rejecting this ticket.');
      return;
    }

    const defaultMsg =
      closureActionType === 'rejected'
        ? `Rejected by IT: ${trimmed}`
        : trimmed
          ? `Closed as No Action Needed: ${trimmed}`
          : 'Closed as No Action Needed';

    onUpdateStatus(ticket.id, closureActionType, defaultMsg, undefined, {
      closureReason: trimmed || undefined,
    });
    setClosureActionType(null);
    setClosureReasonInput('');
    setClosureError(null);
  };

  const handleItEscalateWithQuotation = () => {
    if (!quotationAmount) {
      alert('Please provide a quotation amount before escalating.');
      return;
    }
    onUpdateStatus(
      ticket.id,
      'awaiting_manager_approval',
      `Approved by IT - Escalated to Manager with Quotation: Rs ${quotationAmount}`,
      Number(quotationAmount),
      ticket.assetId
        ? {
            addToAssetTimeline: true,
            assetId: ticket.assetId,
            closureReason: `Quotation attached: Rs ${quotationAmount}`,
          }
        : undefined
    );
  };

  const handleManagerApprove = () => {
    onUpdateStatus(ticket.id, 'awaiting_it_approval', 'Approved by Manager - Awaiting IT Closure');
  };

  const handleSaveEdit = () => {
    if (onEditTicket) {
      const chosenAsset = editAssetId ? inventory.find((a) => a.id === editAssetId) : null;
      onEditTicket(ticket.id, {
        description: editDescription,
        type: editType,
        justification: editJustification,
        taggedUserIds: editTaggedUsers.map((t) => t.userId),
        taggedUsers: editTaggedUsers,
        assetId: chosenAsset ? chosenAsset.id : null,
        assetDeviceId: chosenAsset ? chosenAsset.device_id : null,
      });
    }
    setIsEditing(false);
  };

  const handleDeleteClick = () => {
    if (onDeleteTicket) {
      const confirmMessage = [
        'WARNING: You are about to permanently delete ticket ',
        ticket.id,
        '.\n\nAre you sure you want to proceed?',
      ].join('');

      const confirmed = window.confirm(confirmMessage);
      if (confirmed) {
        onDeleteTicket(ticket.id);
      }
    }
  };

  return (
    <div>
      {/* Detail Header / Back navigation */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '0.85rem',
          marginBottom: '1.275rem',
        }}
      >
        <button
          id="btn-details-back"
          className="btn btn-secondary"
          style={{
            width: '2.2312rem',
            height: '2.2312rem',
            padding: 0,
            borderRadius: '50%',
          }}
          onClick={onBack}
          aria-label="Back to ticket queue"
        >
          <ArrowLeft size={18} />
        </button>
        <div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.425rem',
              marginBottom: '0.2125rem',
            }}
          >
            <span
              style={{
                fontSize: '0.82rem',
                fontFamily: 'var(--font-mono)',
                color: 'var(--color-primary-solid)',
                fontWeight: 'bold',
              }}
            >
              {ticket.id}
            </span>
            {getStatusBadge(ticket.status)}
          </div>
          <h1 className="page-title" style={{ fontSize: '1.4rem', marginBottom: 0 }}>
            {TICKET_TYPE_LABELS[ticket.type]}
          </h1>
        </div>
      </div>

      {/* Two columns details grid */}
      <div className="details-layout">
        {/* Left Column: Description, Justification, Comments */}
        <div>
          <div className="panel" style={{ padding: '1.275rem', marginBottom: '1.275rem' }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: '0.6375rem',
                borderBottom: '0.0531rem solid var(--border-color)',
                paddingBottom: '0.3188rem',
              }}
            >
              <h2 className="panel-title" style={{ fontSize: '0.95rem', margin: 0 }}>
                Ticket Content
              </h2>
              {currentUser.role === 'it' && !isEditing && (
                <div style={{ display: 'flex', gap: '0.425rem' }}>
                  {!isTerminalClosed && (
                    <button
                      className="btn btn-secondary"
                      style={{ padding: '0.2125rem 0.425rem', fontSize: '0.75rem' }}
                      onClick={() => {
                        setEditDescription(ticket.description);
                        setEditJustification(ticket.justification);
                        setEditType(ticket.type);
                        setEditTaggedUsers(ticket.taggedUsers || []);
                        setEditAssetId(ticket.assetId || '');
                        setIsEditing(true);
                      }}
                    >
                      Edit Ticket
                    </button>
                  )}
                  <button
                    id="btn-delete-ticket"
                    className="btn btn-danger"
                    style={{
                      padding: '0.2125rem 0.425rem',
                      fontSize: '0.75rem',
                      backgroundColor: '#dc2626',
                      color: 'white',
                      border: 'none',
                    }}
                    onClick={handleDeleteClick}
                  >
                    Delete Ticket
                  </button>
                </div>
              )}
            </div>

            {isEditing ? (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.6375rem',
                  marginBottom: '1.275rem',
                }}
              >
                <div>
                  <label className="form-label" style={{ fontSize: '0.8rem', marginBottom: '0.2125rem' }}>
                    Category Type
                  </label>
                  <select
                    className="form-input"
                    value={editType}
                    onChange={(e) => setEditType(e.target.value as TicketType)}
                  >
                    {TICKET_TYPE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="form-label" style={{ fontSize: '0.8rem', marginBottom: '0.2125rem' }}>
                    Description (use @ to tag users)
                  </label>
                  <UserMentionTextarea
                    value={editDescription}
                    onChange={setEditDescription}
                    taggedUsers={editTaggedUsers}
                    onTaggedUsersChange={setEditTaggedUsers}
                    availableUsers={taggableUsers}
                  />
                </div>
                {inventory.length > 0 && (
                  <div>
                    <label className="form-label" style={{ fontSize: '0.8rem', marginBottom: '0.2125rem' }}>
                      Linked IT Asset / Device (Optional)
                    </label>
                    <select className="form-input" value={editAssetId} onChange={(e) => setEditAssetId(e.target.value)}>
                      <option value="">-- No Specific Asset Linked --</option>
                      {prioritizedAssets.map((asset) => (
                        <option key={asset.id} value={asset.id}>
                          {asset.device_id} — {asset.company} {asset.category}
                          {asset.assigned_user_name ? ` (${asset.assigned_user_name})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                {editType === 'upgrade' && (
                  <div>
                    <label className="form-label" style={{ fontSize: '0.8rem', marginBottom: '0.2125rem' }}>
                      Justification
                    </label>
                    <textarea
                      className="form-input"
                      style={{ minHeight: '4.25rem' }}
                      value={editJustification}
                      onChange={(e) => setEditJustification(e.target.value)}
                    />
                  </div>
                )}
                <div
                  style={{
                    display: 'flex',
                    gap: '0.425rem',
                    justifyContent: 'flex-end',
                  }}
                >
                  <button className="btn btn-secondary" onClick={() => setIsEditing(false)}>
                    Cancel
                  </button>
                  <button className="btn btn-primary" onClick={handleSaveEdit}>
                    Save Changes
                  </button>
                </div>
              </div>
            ) : (
              <>
                {/* Conditional Details Based on Ticket Type */}
                {(ticket.type === 'hardware' ||
                  ticket.type === 'software' ||
                  ticket.type === 'email' ||
                  ticket.type === 'others') && (
                  <>
                    <h3
                      style={{
                        fontSize: '0.85rem',
                        fontWeight: 600,
                        margin: '0 0 0.425rem 0',
                      }}
                    >
                      {ticket.type === 'email'
                        ? 'Email Issue Details'
                        : ticket.type === 'others'
                          ? 'Issue Details'
                          : 'Problem Details'}
                    </h3>
                    <div className="desc-card">
                      <MentionText text={ticket.description} taggedUsers={ticket.taggedUsers} />
                    </div>
                  </>
                )}

                {ticket.type === 'maintenance' && (
                  <>
                    <h3
                      style={{
                        fontSize: '0.85rem',
                        fontWeight: 600,
                        margin: '0 0 0.425rem 0',
                      }}
                    >
                      Maintenance Details
                    </h3>
                    <div className="desc-card">
                      <MentionText text={ticket.description} taggedUsers={ticket.taggedUsers} />
                    </div>
                  </>
                )}

                {ticket.type === 'installation' && (
                  <>
                    <h3
                      style={{
                        fontSize: '0.85rem',
                        fontWeight: 600,
                        margin: '0 0 0.425rem 0',
                      }}
                    >
                      Software List
                    </h3>
                    <div className="desc-card">
                      <ul style={{ paddingLeft: '1.0625rem', margin: 0 }}>
                        {ticket.description.split('\n').map((software, index) => (
                          <li key={index} style={{ marginBottom: '0.2125rem' }}>
                            <MentionText text={software} taggedUsers={ticket.taggedUsers} />
                          </li>
                        ))}
                      </ul>
                    </div>
                  </>
                )}

                {ticket.type === 'upgrade' && (
                  <>
                    <h3
                      style={{
                        fontSize: '0.85rem',
                        fontWeight: 600,
                        margin: '0 0 0.425rem 0',
                      }}
                    >
                      What to Upgrade
                    </h3>
                    <div className="desc-card" style={{ marginBottom: '1.0625rem' }}>
                      <ul style={{ paddingLeft: '1.0625rem', margin: 0 }}>
                        {ticket.description.split('\n').map((item, index) => (
                          <li key={index} style={{ marginBottom: '0.2125rem' }}>
                            <MentionText text={item} taggedUsers={ticket.taggedUsers} />
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="justification-card">
                      <span className="justification-title">
                        <FileText size={14} />
                        Justifications
                      </span>
                      <p
                        style={{
                          color: 'var(--text-primary)',
                          fontSize: '0.9rem',
                          marginTop: '0.425rem',
                        }}
                      >
                        {ticket.justification}
                      </p>
                    </div>
                  </>
                )}
              </>
            )}

            {/* Comments Thread */}
            <div className="comments-container">
              <h2 className="panel-title" style={{ fontSize: '0.95rem', marginBottom: '0.85rem' }}>
                Conversation Threads ({ticket.comments.length})
              </h2>

              <div className="comments-timeline">
                {ticket.comments.map((comment) => (
                  <div className="comment-card" key={comment.id}>
                    <div
                      className="comment-avatar"
                      style={{
                        backgroundColor: 'var(--color-primary)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: '0.7rem',
                        fontWeight: 700,
                        color: 'white',
                      }}
                    >
                      {comment.authorName
                        .split(' ')
                        .map((n: string) => n[0])
                        .join('')
                        .toUpperCase()
                        .slice(0, 2)}
                    </div>
                    <div className="comment-body">
                      <div className="comment-header">
                        <div>
                          <span className="comment-author-name">{comment.authorName}</span>
                          <span
                            className={`role-badge-pill role-badge-${comment.authorRole}`}
                            style={{
                              fontSize: '0.6rem',
                              padding: '0.0531rem 0.3188rem',
                              marginLeft: '0.3188rem',
                            }}
                          >
                            {getRoleLabel(comment.authorRole)}
                          </span>
                        </div>
                        <span className="comment-date">{formatDate(comment.createdAt)}</span>
                      </div>
                      <div className="comment-text">{comment.content}</div>
                    </div>
                  </div>
                ))}
                {ticket.comments.length === 0 && (
                  <div
                    style={{
                      textAlign: 'center',
                      padding: '1.275rem 0',
                      color: 'var(--text-muted)',
                      fontSize: '0.85rem',
                    }}
                  >
                    No messages recorded. Post a comment below.
                  </div>
                )}
              </div>

              {/* Add Comment */}
              {currentUser.role !== 'executive' && (
                <div
                  style={{
                    display: 'flex',
                    gap: '0.7438rem',
                    alignItems: 'flex-start',
                  }}
                >
                  <div
                    className="comment-avatar"
                    style={{
                      backgroundColor: 'var(--color-primary)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '0.7rem',
                      fontWeight: 700,
                      color: 'white',
                    }}
                  >
                    {currentUser.name
                      .split(' ')
                      .map((n: string) => n[0])
                      .join('')
                      .toUpperCase()
                      .slice(0, 2)}
                  </div>
                  <form
                    onSubmit={handleSubmitComment}
                    style={{
                      flex: 1,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.5313rem',
                    }}
                  >
                    <textarea
                      id="add-comment-textarea"
                      className="form-input"
                      style={{ minHeight: '4.25rem', resize: 'vertical' }}
                      placeholder="Enter an update or note..."
                      value={commentText}
                      onChange={(e) => setCommentText(e.target.value)}
                      onKeyDown={(e) => {
                        // Check for Ctrl + Enter or Cmd + Enter (for Mac users)
                        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                          e.preventDefault(); // Prevents a newline from being added
                          handleSubmitComment(e); // Submits the form
                        }
                      }}
                    />
                    <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                      <button
                        id="btn-submit-comment"
                        type="submit"
                        className="btn btn-primary"
                        style={{ padding: '0.425rem 0.85rem' }}
                      >
                        <Send size={12} />
                        Post Update
                      </button>
                    </div>
                  </form>
                </div>
              )}
            </div>
          </div>

          {/* Ticket Activity log timeline */}
          <div className="panel" style={{ padding: '1.275rem' }}>
            <h2 className="panel-title" style={{ fontSize: '0.95rem', marginBottom: '1.0625rem' }}>
              Workflow Activity Timeline
            </h2>
            <div className="timeline">
              {ticket.activityLogs.map((log) => (
                <div className="timeline-item" key={log.id}>
                  <div className="timeline-icon-box">
                    <Calendar size={16} />
                  </div>
                  <div className="timeline-details">
                    <div className="timeline-header">
                      <span className="timeline-action">{log.action}</span>
                      <span className="timeline-time">{formatDate(log.timestamp)}</span>
                    </div>
                    <div className="timeline-actor">
                      Performed by: <strong>{log.performedByName}</strong>
                      <span
                        className={`role-badge-pill role-badge-${log.performedByRole}`}
                        style={{
                          fontSize: '0.58rem',
                          padding: '0.0531rem 0.2656rem',
                          marginLeft: '0.3188rem',
                        }}
                      >
                        {getRoleLabel(log.performedByRole)}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right Column: Workflow Action buttons and details metadata */}
        <div>
          {/* Action Decision Control Box */}
          <div className="panel" style={{ padding: '1.0625rem', marginBottom: '1.275rem' }}>
            <h2 className="panel-title" style={{ fontSize: '0.95rem', marginBottom: '0.85rem' }}>
              Approval Decisions
            </h2>

            {/* Workflow actions triggers */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6375rem' }}>
              {canItApprove && (
                <>
                  <button
                    id="btn-it-resolve"
                    className="btn btn-success"
                    style={{ width: '100%' }}
                    onClick={handleOpenResolveModal}
                  >
                    <CheckCircle2 size={16} />
                    Mark as Resolved
                  </button>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
                    <button
                      id="btn-it-reject"
                      type="button"
                      className="btn btn-danger"
                      style={{ width: '100%', fontSize: '0.8rem', padding: '0.48rem 0.6rem' }}
                      onClick={() => {
                        setClosureError(null);
                        setClosureReasonInput('');
                        setClosureActionType('rejected');
                      }}
                    >
                      <Ban size={14} />
                      Reject
                    </button>
                    <button
                      id="btn-it-no-action"
                      type="button"
                      className="btn btn-warning"
                      style={{ width: '100%', fontSize: '0.8rem', padding: '0.48rem 0.6rem' }}
                      onClick={() => {
                        setClosureError(null);
                        setClosureReasonInput('');
                        setClosureActionType('no_action_needed');
                      }}
                    >
                      <MinusCircle size={14} />
                      No Action Needed
                    </button>
                  </div>

                  {ticket.quotation === undefined ||
                    (ticket.quotation === null && (
                      <div
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '0.425rem',
                          marginTop: '0.6375rem',
                          borderTop: '0.0531rem solid var(--border-color)',
                          paddingTop: '0.6375rem',
                        }}
                      >
                        <label
                          htmlFor="quotation-input"
                          className="form-label"
                          style={{ fontSize: '0.8rem', marginBottom: 0 }}
                        >
                          Quotation Amount (Rs)
                        </label>
                        <input
                          id="quotation-input"
                          type="number"
                          className="form-input"
                          placeholder="Enter amount"
                          value={quotationAmount}
                          onChange={(e) => setQuotationAmount(e.target.value)}
                        />
                        <button
                          id="btn-it-escalate"
                          className="btn btn-success"
                          style={{ width: '100%' }}
                          onClick={handleItEscalateWithQuotation}
                        >
                          <CheckCircle2 size={16} />
                          Attach Quotation
                        </button>
                      </div>
                    ))}
                </>
              )}

              {canManagerApprove && (
                <button
                  id="btn-manager-approve"
                  className="btn btn-success"
                  style={{
                    width: '100%',
                    backgroundColor: 'var(--status-manager-approval)',
                    color: 'white',
                    border: 'none',
                  }}
                  onClick={handleManagerApprove}
                >
                  <Award size={16} />
                  Manager Approve Ticket
                </button>
              )}

              {!canItApprove && !canManagerApprove && !canItClose && (
                <div
                  style={{
                    padding: '0.6375rem',
                    textAlign: 'center',
                    backgroundColor: 'var(--bg-primary)',
                    border: '0.0531rem solid var(--border-color)',
                    borderRadius: 'var(--radius-md)',
                  }}
                >
                  <ShieldAlert
                    size={20}
                    style={{
                      color: 'var(--text-muted)',
                      marginBottom: '0.2125rem',
                    }}
                  />
                  <p
                    style={{
                      fontSize: '0.78rem',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    {isTerminalClosed
                      ? `This ticket is closed (${ticket.status === 'rejected' ? 'Rejected' : ticket.status === 'no_action_needed' ? 'No Action Needed' : 'Resolved'}). No further workflow transitions are possible.`
                      : 'No actions currently required for your role.'}
                  </p>
                  {isTerminalClosed && ticket.closureReason && (
                    <p style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginTop: '0.3rem' }}>
                      Note: {ticket.closureReason}
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Assignee modification dropdown for IT users only */}
            {currentUser.role === 'it' && !isTerminalClosed && (
              <div
                style={{
                  marginTop: '1.0625rem',
                  paddingTop: '0.85rem',
                  borderTop: '0.0531rem solid var(--border-color)',
                }}
              >
                <label
                  htmlFor="assignee-select-details"
                  className="form-label"
                  style={{
                    fontSize: '0.78rem',
                    textTransform: 'uppercase',
                    marginBottom: '0.3188rem',
                  }}
                >
                  Assign Support Engineer
                </label>
                <select
                  id="assignee-select-details"
                  className="form-input"
                  style={{ backgroundColor: 'var(--bg-primary)' }}
                  value={ticket.assigneeId || ''}
                  onChange={(e) => {
                    const sel = itUsers.find((u) => u.id === e.target.value);
                    if (sel) {
                      onAssignTicket(ticket.id, sel.id, sel.name);
                    }
                  }}
                >
                  <option value="" disabled>
                    -- Select IT Assignee --
                  </option>
                  {itUsers.map((user) => (
                    <option key={user.id} value={user.id}>
                      {user.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Ticket Information Panel */}
          <div className="panel" style={{ padding: '1.0625rem' }}>
            <h2 className="panel-title" style={{ fontSize: '0.95rem', marginBottom: '0.85rem' }}>
              Ticket Details
            </h2>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              {/* Type Category */}
              <div>
                <span className="form-label" style={{ fontSize: '0.72rem', textTransform: 'uppercase' }}>
                  Category Type
                </span>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.425rem',
                    marginTop: '0.2125rem',
                  }}
                >
                  <Tag size={16} style={{ color: 'var(--text-muted)' }} />
                  <span style={{ fontSize: '0.88rem', fontWeight: 600 }}>{TICKET_TYPE_LABELS[ticket.type]}</span>
                </div>
              </div>

              {/* Quotation */}
              {ticket.quotation !== undefined && ticket.quotation !== null && (
                <div>
                  <span className="form-label" style={{ fontSize: '0.72rem', textTransform: 'uppercase' }}>
                    Quotation Amount
                  </span>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.425rem',
                      marginTop: '0.2125rem',
                    }}
                  >
                    <Tag size={16} style={{ color: 'var(--text-muted)' }} />
                    <span style={{ fontSize: '0.88rem', fontWeight: 600 }}>Rs {ticket.quotation}</span>
                  </div>
                </div>
              )}

              {/* Reporter details */}
              <div>
                <span className="form-label" style={{ fontSize: '0.72rem', textTransform: 'uppercase' }}>
                  Raised By
                </span>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.425rem',
                    marginTop: '0.2125rem',
                  }}
                >
                  <User size={16} style={{ color: 'var(--text-muted)' }} />
                  <div style={{ display: 'flex', flexDirection: 'column' }}>
                    <span style={{ fontSize: '0.88rem', fontWeight: 600 }}>{ticket.reporterName}</span>
                    <span
                      style={{
                        fontSize: '0.75rem',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      {ticket.reporterEmail}
                    </span>
                  </div>
                </div>
              </div>

              {/* Support Assignee details */}
              <div>
                <span className="form-label" style={{ fontSize: '0.72rem', textTransform: 'uppercase' }}>
                  Assigned Engineer
                </span>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.425rem',
                    marginTop: '0.2125rem',
                  }}
                >
                  <UserCheck size={16} style={{ color: 'var(--text-muted)' }} />
                  <span style={{ fontSize: '0.88rem', fontWeight: 600 }}>
                    {ticket.assigneeName || 'Not Assigned Yet'}
                  </span>
                </div>
              </div>

              {/* Tagged Users (On Behalf Of) */}
              {ticket.taggedUsers && ticket.taggedUsers.length > 0 && (
                <div>
                  <span className="form-label" style={{ fontSize: '0.72rem', textTransform: 'uppercase' }}>
                    Tagged Users
                  </span>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', marginTop: '0.3rem' }}>
                    <Users size={15} style={{ color: 'var(--text-muted)', marginTop: '0.15rem' }} />
                    {ticket.taggedUsers.map((tag) => (
                      <span key={tag.userId} className="ticket-mention-pill">
                        @{tag.userName}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Linked Asset / Device */}
              {(linkedAsset || ticket.assetDeviceId) && (
                <div>
                  <span className="form-label" style={{ fontSize: '0.72rem', textTransform: 'uppercase' }}>
                    Linked IT Asset
                  </span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.425rem', marginTop: '0.2125rem' }}>
                    <HardDrive size={16} style={{ color: 'var(--text-muted)' }} />
                    {linkedAsset && onOpenAsset ? (
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{
                          padding: '0.2rem 0.55rem',
                          fontSize: '0.78rem',
                          fontFamily: 'var(--font-mono)',
                          color: '#93c5fd',
                        }}
                        onClick={() => onOpenAsset(linkedAsset.id)}
                      >
                        {linkedAsset.device_id}
                      </button>
                    ) : (
                      <span style={{ fontSize: '0.85rem', fontFamily: 'var(--font-mono)', fontWeight: 600 }}>
                        {linkedAsset?.device_id || ticket.assetDeviceId}
                      </span>
                    )}
                  </div>
                </div>
              )}

              {/* Date Created */}
              <div>
                <span className="form-label" style={{ fontSize: '0.72rem', textTransform: 'uppercase' }}>
                  Date Created
                </span>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.425rem',
                    marginTop: '0.2125rem',
                  }}
                >
                  <Calendar size={16} style={{ color: 'var(--text-muted)' }} />
                  <span
                    style={{
                      fontSize: '0.82rem',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    {formatDate(ticket.createdAt)}
                  </span>
                </div>
              </div>

              {/* Date Updated */}
              <div>
                <span className="form-label" style={{ fontSize: '0.72rem', textTransform: 'uppercase' }}>
                  Last Activity
                </span>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.425rem',
                    marginTop: '0.2125rem',
                  }}
                >
                  <Calendar size={16} style={{ color: 'var(--text-muted)' }} />
                  <span
                    style={{
                      fontSize: '0.82rem',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    {formatDate(ticket.updatedAt)}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Resolve Ticket Prompt Modal — asks whether to add Repair/Maintenance node to Asset Timeline */}
      {resolveModalOpen && (
        <div className="modal-overlay" onClick={() => setResolveModalOpen(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="panel-header inv-modal-header">
              <h2 className="panel-title inv-modal-title">Resolve Ticket {ticket.id}</h2>
              <button
                type="button"
                className="btn btn-secondary inv-modal-close-btn"
                onClick={() => setResolveModalOpen(false)}
              >
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleConfirmResolve}>
              <div className="inv-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                {resolveError && <div className="inv-error-msg">{resolveError}</div>}

                <div>
                  <label className="form-label" style={{ display: 'block', marginBottom: '0.45rem' }}>
                    Add this ticket to an Asset Timeline?
                  </label>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
                    <button
                      type="button"
                      className={`btn ${addToTimeline ? 'btn-primary' : 'btn-secondary'}`}
                      onClick={() => {
                        setAddToTimeline(true);
                        setResolveError(null);
                      }}
                    >
                      Yes — Add Node
                    </button>
                    <button
                      type="button"
                      className={`btn ${!addToTimeline ? 'btn-primary' : 'btn-secondary'}`}
                      onClick={() => {
                        setAddToTimeline(false);
                        setResolveError(null);
                      }}
                    >
                      No — Resolve Only
                    </button>
                  </div>
                </div>

                {addToTimeline && (
                  <>
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label htmlFor="resolve-asset-select" className="form-label">
                        Select Asset (Device ID) *
                      </label>
                      <select
                        id="resolve-asset-select"
                        className="form-input"
                        value={resolveAssetId}
                        onChange={(e) => setResolveAssetId(e.target.value)}
                        required={addToTimeline}
                      >
                        <option value="">-- Select IT Device --</option>
                        {prioritizedAssets.map((asset) => (
                          <option key={asset.id} value={asset.id}>
                            {asset.device_id} — {asset.company} {asset.category}
                            {asset.assigned_user_name ? ` (${asset.assigned_user_name})` : ''}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div
                      style={{
                        backgroundColor: 'rgba(245, 158, 11, 0.1)',
                        border: '0.0531rem solid rgba(245, 158, 11, 0.35)',
                        borderRadius: 'var(--radius-md)',
                        padding: '0.55rem 0.75rem',
                        fontSize: '0.78rem',
                        color: 'var(--text-primary)',
                      }}
                    >
                      A <strong>Repair/Maintenance</strong> node will be added to the selected asset&apos;s timeline
                      with category <strong>{TICKET_TYPE_LABELS[ticket.type]}</strong>.
                    </div>
                  </>
                )}

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label htmlFor="resolve-note-input" className="form-label">
                    Resolution Note
                  </label>
                  <textarea
                    id="resolve-note-input"
                    className="form-input"
                    style={{ minHeight: '4.25rem', resize: 'vertical' }}
                    value={resolveNote}
                    onChange={(e) => setResolveNote(e.target.value)}
                    placeholder="Summary of resolution or repair performed..."
                  />
                </div>
              </div>
              <div className="inv-modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setResolveModalOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-success">
                  <CheckCircle2 size={15} />
                  Confirm Resolve
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reject / No Action Needed Closure Modal */}
      {closureActionType && (
        <div className="modal-overlay" onClick={() => setClosureActionType(null)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="panel-header inv-modal-header">
              <h2 className="panel-title inv-modal-title">
                {closureActionType === 'rejected' ? 'Reject Ticket' : 'Mark as No Action Needed'}
              </h2>
              <button
                type="button"
                className="btn btn-secondary inv-modal-close-btn"
                onClick={() => setClosureActionType(null)}
              >
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleConfirmClosure}>
              <div className="inv-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                {closureError && <div className="inv-error-msg">{closureError}</div>}
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label htmlFor="closure-reason-input" className="form-label">
                    {closureActionType === 'rejected' ? 'Rejection Reason *' : 'Note (Optional)'}
                  </label>
                  <textarea
                    id="closure-reason-input"
                    className="form-input"
                    style={{ minHeight: '4.5rem', resize: 'vertical' }}
                    placeholder={
                      closureActionType === 'rejected'
                        ? 'Explain why this ticket is being rejected...'
                        : 'Explain why no action is needed...'
                    }
                    value={closureReasonInput}
                    onChange={(e) => setClosureReasonInput(e.target.value)}
                    required={closureActionType === 'rejected'}
                  />
                </div>
              </div>
              <div className="inv-modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setClosureActionType(null)}>
                  Cancel
                </button>
                <button
                  type="submit"
                  className={`btn ${closureActionType === 'rejected' ? 'btn-danger' : 'btn-warning'}`}
                >
                  {closureActionType === 'rejected' ? 'Confirm Rejection' : 'Confirm No Action Needed'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
