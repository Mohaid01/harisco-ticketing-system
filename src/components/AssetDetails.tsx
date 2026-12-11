import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  Camera,
  CheckCircle2,
  DollarSign,
  Download,
  HardDrive,
  Package,
  RefreshCw,
  Tag,
  Ticket as TicketIcon,
  Trash2,
  User,
  UserCheck,
  UserMinus,
  Wrench,
  X,
} from 'lucide-react';
import React, { useRef, useState } from 'react';

import type {
  AppUser,
  AssetTimelineImage,
  AssetTimelineNode,
  AssetTimelineNodeType,
  Inventory,
  InventoryStatus,
  Ticket,
} from '../types';

import {
  ASSET_TIMELINE_NODE_META,
  INVENTORY_CATEGORY_OPTIONS,
  INVENTORY_STATUS_LABELS,
  INVENTORY_STATUS_OPTIONS,
  TICKET_TYPE_LABELS,
} from '../constants';
import '../tabs/ActivityLogs/ActivityLog.css';
import { formatEmployeeCode } from '../utils';

interface AssetDetailsProps {
  asset: Inventory;
  timelineNodes: AssetTimelineNode[];
  timelineLoading?: boolean;
  linkedTickets: Ticket[];
  users: AppUser[];
  currentUser: AppUser;
  onBack: () => void;
  onAssignClick: (assetId: string) => void;
  onRotateClick: (assetId: string) => void;
  onUnassignClick: (asset: Inventory) => void;
  onStatusChange: (assetId: string, status: InventoryStatus) => void;
  onDisposeInventory?: (assetId: string, disposalType: 'salvage' | 'sell') => void;
  onUploadTimelineImages: (assetId: string, nodeId: string, files: FileList) => Promise<void>;
  onDeleteTimelineImage: (assetId: string, nodeId: string, imageId: string) => Promise<void>;
  onOpenTicket: (ticketId: string) => void;
}

const formatDate = (dateStr: string | null | undefined) => {
  if (!dateStr) return '—';
  const date = new Date(dateStr);
  if (isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-US', {
    weekday: 'short',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const getNodeIcon = (nodeType: AssetTimelineNodeType) => {
  switch (nodeType) {
    case 'Stock':
      return <Package size={16} />;
    case 'Assign':
      return <UserCheck size={16} />;
    case 'Rotate':
      return <RefreshCw size={16} />;
    case 'Un-Assign':
      return <UserMinus size={16} />;
    case 'Repair/Maintenance':
      return <Wrench size={16} />;
  }
};

export const AssetDetails: React.FC<AssetDetailsProps> = ({
  asset,
  timelineNodes,
  timelineLoading = false,
  linkedTickets,
  users,
  currentUser,
  onBack,
  onAssignClick,
  onRotateClick,
  onUnassignClick,
  onDisposeInventory,
  onUploadTimelineImages,
  onDeleteTimelineImage,
  onOpenTicket,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadingNodeId, setUploadingNodeId] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [lightboxSrc, setLightboxSrc] = useState<{ url: string; caption: string } | null>(null);

  const isIT = currentUser.role === 'it' || currentUser.role === 'factory_it';
  const assignedUser = asset.assigned_user_id ? users.find((u) => u.id === asset.assigned_user_id) : null;

  const statusOpt = INVENTORY_STATUS_OPTIONS.find((o) => o.value.toLowerCase() === (asset.status || '').toLowerCase());
  const categoryOpt = INVENTORY_CATEGORY_OPTIONS.find(
    (o) => o.value.toLowerCase() === (asset.category || '').toLowerCase()
  );

  // Order newest first so the most recent node is always at the top
  const orderedNodes = [...timelineNodes].sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );

  const handleFileSelected = async (nodeId: string, files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploadError(null);
    for (const file of Array.from(files)) {
      if (!file.type.startsWith('image/')) {
        setUploadError('Only image files (JPG, PNG, WEBP) are allowed.');
        return;
      }
      if (file.size > 10 * 1024 * 1024) {
        setUploadError('Each image must be smaller than 10 MB.');
        return;
      }
    }

    setUploadingNodeId(nodeId);
    try {
      await onUploadTimelineImages(asset.id, nodeId, files);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Failed to upload image.');
    } finally {
      setUploadingNodeId(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const canPreviewAttachment = !!asset.attachment && asset.attachment.startsWith('data:image/');

  const isAssigned = asset.status === 'Assigned' || asset.assignment_scope === 'entity';

  return (
    <div>
      {/* Header / Back Navigation (matches TicketDetails) */}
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
          aria-label="Back to asset inventory"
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
              flexWrap: 'wrap',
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
              {asset.device_id}
            </span>
            <span
              className="badge"
              style={{
                backgroundColor: statusOpt?.bg || 'rgba(100, 116, 139, 0.12)',
                color: statusOpt?.color || '#64748b',
              }}
            >
              {INVENTORY_STATUS_LABELS[asset.status] || asset.status}
            </span>
            <span
              className="badge"
              style={{
                backgroundColor: categoryOpt?.bg || 'rgba(100, 116, 139, 0.12)',
                color: categoryOpt?.color || '#64748b',
              }}
            >
              {categoryOpt?.label || asset.category}
            </span>
          </div>
          <h1 className="page-title" style={{ fontSize: '1.4rem', marginBottom: 0 }}>
            {asset.company} {categoryOpt?.label || asset.category}
          </h1>
        </div>
      </div>

      {/* Two-column Details Grid (mirrors TicketDetails) */}
      <div className="details-layout">
        {/* Left Column: Asset Overview & Lifecycle Timeline */}
        <div>
          {/* Asset Details Panel */}
          <div className="panel" style={{ padding: '1.275rem', marginBottom: '1.275rem' }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: '0.85rem',
                borderBottom: '0.0531rem solid var(--border-color)',
                paddingBottom: '0.425rem',
              }}
            >
              <h2 className="panel-title" style={{ fontSize: '0.95rem', margin: 0 }}>
                <HardDrive size={16} />
                Asset Specifications
              </h2>
              <span style={{ fontSize: '0.78rem', fontFamily: 'var(--font-mono)', color: 'var(--text-secondary)' }}>
                SN/MAC: {asset.sn_mac_address || '—'}
              </span>
            </div>

            <div className="desc-card" style={{ marginBottom: asset.attachment ? '1rem' : 0 }}>
              {asset.details || 'No specifications recorded.'}
            </div>

            {asset.attachment && (
              <div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: '0.4rem',
                  }}
                >
                  <span className="form-label" style={{ fontSize: '0.78rem', margin: 0 }}>
                    Registration Attachment
                  </span>
                  <a
                    href={asset.attachment}
                    download={`${asset.device_id}-attachment`}
                    className="btn btn-secondary"
                    style={{ padding: '0.25rem 0.6rem', fontSize: '0.75rem', textDecoration: 'none' }}
                  >
                    <Download size={13} /> Download
                  </a>
                </div>
                {canPreviewAttachment && (
                  <img
                    src={asset.attachment}
                    alt={`${asset.device_id} attachment`}
                    style={{
                      maxWidth: '100%',
                      maxHeight: '14rem',
                      objectFit: 'contain',
                      borderRadius: 'var(--radius-md)',
                      border: '0.0531rem solid var(--border-color)',
                      cursor: 'pointer',
                      backgroundColor: 'var(--bg-primary)',
                    }}
                    onClick={() =>
                      setLightboxSrc({
                        url: asset.attachment!,
                        caption: `${asset.device_id} — Registration Attachment`,
                      })
                    }
                  />
                )}
              </div>
            )}
          </div>

          {/* Asset Lifecycle Timeline Panel */}
          <div className="panel" style={{ padding: '1.275rem' }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: '1.0625rem',
                flexWrap: 'wrap',
                gap: '0.5rem',
              }}
            >
              <h2 className="panel-title" style={{ fontSize: '0.95rem', margin: 0 }}>
                Asset Lifecycle Timeline ({orderedNodes.length})
              </h2>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                Newest activity shown first · Photos enabled on latest node
              </span>
            </div>

            {uploadError && (
              <div className="inv-error-msg" style={{ marginBottom: '0.85rem' }}>
                {uploadError}
              </div>
            )}

            {timelineLoading ? (
              <div style={{ padding: '1.5rem 0', textAlign: 'center', color: 'var(--text-secondary)' }}>
                Loading asset timeline...
              </div>
            ) : orderedNodes.length === 0 ? (
              <div
                style={{ padding: '1.5rem 0', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.85rem' }}
              >
                No lifecycle nodes recorded yet for this asset.
              </div>
            ) : (
              <div className="timeline">
                {orderedNodes.map((node, index) => {
                  const isLatestNode = index === 0 || !!node.isLatest;
                  const meta = ASSET_TIMELINE_NODE_META[node.node_type];
                  const nodeImages: AssetTimelineImage[] = node.images || [];

                  return (
                    <div className="timeline-item" key={node.id}>
                      <div
                        className="timeline-icon-box"
                        style={{
                          backgroundColor: meta.bg,
                          borderColor: meta.border,
                          color: meta.color,
                        }}
                      >
                        {getNodeIcon(node.node_type)}
                      </div>

                      <div className={`timeline-details ${isLatestNode ? 'asset-timeline-node-latest' : ''}`}>
                        <div
                          className="timeline-header"
                          style={{ alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                            <span
                              className="badge"
                              style={{
                                backgroundColor: meta.bg,
                                color: meta.color,
                                border: `0.0531rem solid ${meta.border}`,
                              }}
                            >
                              {meta.label}
                            </span>
                            {isLatestNode && (
                              <span
                                className="badge"
                                style={{
                                  backgroundColor: 'rgba(14, 82, 155, 0.2)',
                                  color: '#93c5fd',
                                  border: '0.0531rem solid rgba(59, 130, 246, 0.35)',
                                }}
                              >
                                Most Recent
                              </span>
                            )}
                            <span className="timeline-action">{node.title}</span>
                          </div>
                          <span className="timeline-time">{formatDate(node.created_at)}</span>
                        </div>

                        {/* Node-specific structured metadata */}
                        {node.node_type === 'Assign' && (node.to_user_name || node.to_location) && (
                          <div className="asset-timeline-meta-row">
                            <UserCheck size={13} style={{ color: meta.color }} />
                            <span>
                              Assigned to{' '}
                              <strong style={{ color: 'var(--text-primary)' }}>
                                {node.assignment_scope === 'entity'
                                  ? `${node.to_location || 'Entity Pool'}${node.to_entity ? ` (${node.to_entity})` : ''}`
                                  : node.to_user_name}
                              </strong>
                            </span>
                          </div>
                        )}

                        {node.node_type === 'Rotate' && (
                          <div className="asset-timeline-meta-row">
                            <RefreshCw size={13} style={{ color: meta.color }} />
                            <span>
                              <strong style={{ color: 'var(--text-primary)' }}>
                                {node.from_user_name || node.from_location || 'Previous Holder'}
                              </strong>
                            </span>
                            <ArrowRight size={13} style={{ color: 'var(--text-muted)' }} />
                            <span>
                              <strong style={{ color: 'var(--text-primary)' }}>
                                {node.assignment_scope === 'entity'
                                  ? `${node.to_location || 'Entity Pool'}${node.to_entity ? ` (${node.to_entity})` : ''}`
                                  : node.to_user_name || 'New Holder'}
                              </strong>
                            </span>
                          </div>
                        )}

                        {node.node_type === 'Un-Assign' && (node.from_user_name || node.from_location) && (
                          <div className="asset-timeline-meta-row">
                            <UserMinus size={13} style={{ color: meta.color }} />
                            <span>
                              Returned from{' '}
                              <strong style={{ color: 'var(--text-primary)' }}>
                                {node.from_user_name || node.from_location}
                              </strong>{' '}
                              to Stock
                            </span>
                          </div>
                        )}

                        {node.node_type === 'Repair/Maintenance' && (
                          <div className="asset-timeline-meta-row">
                            <TicketIcon size={13} style={{ color: meta.color }} />
                            {node.ticket_id && (
                              <button
                                type="button"
                                className="btn btn-secondary"
                                style={{
                                  padding: '0.15rem 0.5rem',
                                  fontSize: '0.74rem',
                                  fontFamily: 'var(--font-mono)',
                                  color: '#93c5fd',
                                }}
                                onClick={() => onOpenTicket(node.ticket_id!)}
                              >
                                {node.ticket_id}
                              </button>
                            )}
                            {node.ticket_category && (
                              <span className="badge badge-type">
                                {TICKET_TYPE_LABELS[node.ticket_category] || node.ticket_category}
                              </span>
                            )}
                            <span className="badge badge-closed">Resolved</span>
                          </div>
                        )}

                        {node.notes && <div className="asset-timeline-notes">{node.notes}</div>}

                        <div className="timeline-actor" style={{ marginTop: '0.45rem' }}>
                          Recorded by: <strong>{node.performed_by_name}</strong>
                        </div>

                        {/* Node Pictures (visible on any node that has images) */}
                        {nodeImages.length > 0 && (
                          <div className="asset-timeline-photos-grid">
                            {nodeImages.map((img) => {
                              const imgSrc = img.file_url || `/api/inventory/timeline-images/${img.id}`;
                              return (
                                <div
                                  key={img.id}
                                  className="asset-timeline-photo-card"
                                  onClick={() =>
                                    setLightboxSrc({
                                      url: imgSrc,
                                      caption: `${asset.device_id} · ${meta.label} · ${img.file_name}`,
                                    })
                                  }
                                  title="Click to view full size"
                                >
                                  <img src={imgSrc} alt={img.file_name} />
                                  {isLatestNode && isIT && (
                                    <button
                                      type="button"
                                      className="asset-timeline-photo-remove"
                                      aria-label={`Delete ${img.file_name}`}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        if (window.confirm('Remove this picture from the latest node?')) {
                                          onDeleteTimelineImage(asset.id, node.id, img.id);
                                        }
                                      }}
                                    >
                                      <Trash2 size={11} />
                                    </button>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {/* Upload Picture Control — ONLY on the Most Recent Node */}
                        {isLatestNode && isIT && (
                          <div className="asset-timeline-upload-bar">
                            <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                              Attach condition or handover photos to the current node
                            </span>
                            <div>
                              <input
                                ref={fileInputRef}
                                id="input-timeline-node-photo"
                                type="file"
                                accept="image/jpeg,image/png,image/webp"
                                multiple
                                style={{ display: 'none' }}
                                onChange={(e) => handleFileSelected(node.id, e.target.files)}
                              />
                              <button
                                id="btn-upload-timeline-photo"
                                type="button"
                                className="btn btn-secondary"
                                style={{ padding: '0.32rem 0.65rem', fontSize: '0.78rem' }}
                                disabled={uploadingNodeId === node.id}
                                onClick={() => fileInputRef.current?.click()}
                              >
                                <Camera size={14} />
                                {uploadingNodeId === node.id ? 'Uploading...' : 'Upload Picture'}
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Lifecycle Actions & Metadata */}
        <div>
          {isIT && (
            <div className="panel" style={{ padding: '1.0625rem', marginBottom: '1.275rem' }}>
              <h2 className="panel-title" style={{ fontSize: '0.95rem', marginBottom: '0.85rem' }}>
                Asset Lifecycle Actions
              </h2>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6375rem' }}>
                {asset.status !== 'Disposed' && (
                  <>
                    {!isAssigned && (
                      <button
                        id="btn-asset-assign"
                        type="button"
                        className="btn btn-primary"
                        style={{ width: '100%' }}
                        onClick={() => onAssignClick(asset.id)}
                      >
                        <UserCheck size={16} />
                        Assign Asset
                      </button>
                    )}

                    {isAssigned && (
                      <>
                        <button
                          id="btn-asset-rotate"
                          type="button"
                          className="btn btn-primary"
                          style={{ width: '100%' }}
                          onClick={() => onRotateClick(asset.id)}
                        >
                          <RefreshCw size={16} />
                          Rotate Asset
                        </button>
                        <button
                          id="btn-asset-unassign"
                          type="button"
                          className="btn btn-secondary"
                          style={{ width: '100%' }}
                          onClick={() => onUnassignClick(asset)}
                        >
                          <CheckCircle2 size={16} />
                          Un-Assign to Stock
                        </button>
                      </>
                    )}
                  </>
                )}

                {asset.status !== 'Disposed' && onDisposeInventory && (
                  <div
                    style={{
                      marginTop: '0.6rem',
                      paddingTop: '0.75rem',
                      borderTop: '0.0531rem solid var(--border-color)',
                      display: 'flex',
                      gap: '0.5rem',
                    }}
                  >
                    <button
                      id="btn-asset-dispose-salvage"
                      type="button"
                      className="btn btn-secondary"
                      style={{ flex: 1 }}
                      onClick={() => {
                        if (window.confirm(`Mark ${asset.device_id} as salvaged?`)) {
                          onDisposeInventory(asset.id, 'salvage');
                        }
                      }}
                    >
                      <Trash2 size={14} />
                      Salvage
                    </button>
                    <button
                      id="btn-asset-dispose-sell"
                      type="button"
                      className="btn btn-secondary"
                      style={{ flex: 1 }}
                      onClick={() => {
                        if (window.confirm(`Mark ${asset.device_id} as sold?`)) {
                          onDisposeInventory(asset.id, 'sell');
                        }
                      }}
                    >
                      <DollarSign size={14} />
                      Sell
                    </button>
                  </div>
                )}
                {asset.status === 'Disposed' && (
                  <div
                    style={{
                      marginTop: '0.6rem',
                      paddingTop: '0.75rem',
                      borderTop: '0.0531rem solid var(--border-color)',
                      fontSize: '0.8rem',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    Disposed ({asset.disposal_type || '—'}) on {formatDate(asset.disposed_at)}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Asset Metadata Panel */}
          <div className="panel" style={{ padding: '1.0625rem', marginBottom: '1.275rem' }}>
            <h2 className="panel-title" style={{ fontSize: '0.95rem', marginBottom: '0.85rem' }}>
              Asset Details
            </h2>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              <div>
                <span className="form-label" style={{ fontSize: '0.72rem', textTransform: 'uppercase' }}>
                  Current Holder / Location
                </span>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.425rem', marginTop: '0.2125rem' }}>
                  <User size={16} style={{ color: 'var(--text-muted)' }} />
                  <div style={{ display: 'flex', flexDirection: 'column' }}>
                    <span style={{ fontSize: '0.88rem', fontWeight: 600 }}>
                      {asset.assignment_scope === 'entity'
                        ? `${asset.location || 'Entity Pool'}${asset.entity ? ` (${asset.entity})` : ''}`
                        : assignedUser
                          ? `${assignedUser.name} (${formatEmployeeCode(assignedUser.username || assignedUser.id)})`
                          : asset.assigned_user_name || 'In Stock (Unassigned)'}
                    </span>
                    {assignedUser?.department && (
                      <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                        {assignedUser.department}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div>
                <span className="form-label" style={{ fontSize: '0.72rem', textTransform: 'uppercase' }}>
                  Manufacturer & Entity
                </span>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.425rem', marginTop: '0.2125rem' }}>
                  <Tag size={16} style={{ color: 'var(--text-muted)' }} />
                  <span style={{ fontSize: '0.88rem', fontWeight: 600 }}>
                    {asset.company} · {asset.entity || 'Unassigned Entity'}
                  </span>
                </div>
              </div>

              <div>
                <span className="form-label" style={{ fontSize: '0.72rem', textTransform: 'uppercase' }}>
                  Registered On
                </span>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.425rem', marginTop: '0.2125rem' }}>
                  <Calendar size={16} style={{ color: 'var(--text-muted)' }} />
                  <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                    {formatDate(asset.created_at)}
                  </span>
                </div>
              </div>

              <div>
                <span className="form-label" style={{ fontSize: '0.72rem', textTransform: 'uppercase' }}>
                  Last Updated
                </span>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.425rem', marginTop: '0.2125rem' }}>
                  <Calendar size={16} style={{ color: 'var(--text-muted)' }} />
                  <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                    {formatDate(asset.updated_at)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Linked Repair / Maintenance Tickets Panel */}
          <div className="panel" style={{ padding: '1.0625rem' }}>
            <h2 className="panel-title" style={{ fontSize: '0.95rem', marginBottom: '0.85rem' }}>
              <Wrench size={15} />
              Linked Support Tickets ({linkedTickets.length})
            </h2>

            {linkedTickets.length === 0 ? (
              <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', margin: 0 }}>
                No repair or maintenance tickets linked to this device yet.
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                {linkedTickets.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className="btn btn-secondary"
                    style={{
                      width: '100%',
                      justifyContent: 'space-between',
                      padding: '0.55rem 0.75rem',
                      textAlign: 'left',
                    }}
                    onClick={() => onOpenTicket(t.id)}
                  >
                    <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.78rem', color: '#93c5fd' }}>
                      {t.id}
                    </span>
                    <span className="badge badge-type">{TICKET_TYPE_LABELS[t.type]}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Fullscreen Image Lightbox */}
      {lightboxSrc && (
        <div
          className="modal-overlay"
          style={{
            zIndex: 1100,
            backgroundColor: 'rgba(0, 0, 0, 0.85)',
            padding: '1rem',
          }}
          onClick={() => setLightboxSrc(null)}
        >
          <div
            style={{
              position: 'relative',
              maxWidth: '90vw',
              maxHeight: '90vh',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '0.6rem',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              className="btn btn-secondary"
              style={{
                position: 'absolute',
                top: '-2.5rem',
                right: 0,
                borderRadius: '50%',
                width: '2rem',
                height: '2rem',
                padding: 0,
              }}
              onClick={() => setLightboxSrc(null)}
              aria-label="Close image preview"
            >
              <X size={18} />
            </button>
            <img
              src={lightboxSrc.url}
              alt={lightboxSrc.caption}
              style={{
                maxWidth: '90vw',
                maxHeight: '82vh',
                objectFit: 'contain',
                borderRadius: 'var(--radius-sm)',
                boxShadow: '0 8px 32px rgba(0, 0, 0, 0.6)',
              }}
            />
            <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>{lightboxSrc.caption}</span>
          </div>
        </div>
      )}
    </div>
  );
};
