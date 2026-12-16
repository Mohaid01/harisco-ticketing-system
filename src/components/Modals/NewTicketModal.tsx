import { X } from 'lucide-react';
import React, { useMemo, useState } from 'react';

import type { AppUser, Inventory, TaggedUserRef, TicketType } from '../../types';

import { TICKET_TYPE_OPTIONS } from '../../constants';
import { UserMentionTextarea } from '../UserMentionTextarea';

interface NewTicketModalProps {
  isOpen: boolean;
  onClose: () => void;
  users: AppUser[];
  currentUser: AppUser;
  inventory?: Inventory[];
  onSubmit: (data: {
    description: string;
    justification: string;
    type: TicketType;
    taggedUserIds?: string[];
    taggedUsers?: TaggedUserRef[];
    assetId?: string | null;
    assetDeviceId?: string | null;
  }) => void;
}

export const NewTicketModal: React.FC<NewTicketModalProps> = ({
  isOpen,
  onClose,
  users,
  currentUser,
  inventory = [],
  onSubmit,
}) => {
  const [type, setType] = useState<TicketType>('hardware');
  const [justification, setJustification] = useState('');
  const [description, setDescription] = useState('');
  const [taggedUsers, setTaggedUsers] = useState<TaggedUserRef[]>([]);
  const [selectedAssetId, setSelectedAssetId] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const taggableUsers = useMemo(() => {
    const isIT = currentUser.role === 'it';
    const isManager = currentUser.role === 'manager';
    const isDeptHead = !!currentUser.isDepartmentHead && !!currentUser.department;

    // IT, managers, or department heads can raise tickets on behalf of others
    if (!isIT && !isManager && !isDeptHead) {
      return [];
    }

    const active = users.filter((u) => u.is_active !== 0 && u.id !== currentUser.id);
    // Department heads (who are not IT/Manager) can only tag employees in their own department
    if (isDeptHead && !isIT && !isManager) {
      return active.filter((u) => u.department === currentUser.department);
    }
    return active;
  }, [users, currentUser]);

  // Only one user can be tagged at a time
  const canTagMore = taggedUsers.length < 1;
  const availableForTagging = canTagMore ? taggableUsers : [];

  const handleTaggedUsersChange = (users: TaggedUserRef[]) => {
    if (users.length > 1) return;
    setTaggedUsers(users);
  };

  const prioritizedAssets = useMemo(() => {
    // Show devices assigned to the tagged user (on behalf), else current user's own devices
    const targetUserId = taggedUsers[0]?.userId ?? currentUser.id;
    const ownAssets = inventory.filter((a) => a.assigned_user_id === targetUserId);
    return ownAssets.sort((a, b) => a.device_id.localeCompare(b.device_id));
  }, [inventory, currentUser.id, taggedUsers]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    const finalDescription = description.trim();
    let finalJustification = justification.trim();

    if (
      type === 'hardware' ||
      type === 'software' ||
      type === 'email' ||
      type === 'others' ||
      type === 'installation'
    ) {
      if (!finalDescription) {
        setErrorMsg('Details are required.');
        return;
      }
      finalJustification = 'N/A - Standard Issue';
    } else if (type === 'maintenance') {
      if (!finalDescription) {
        setErrorMsg('Maintenance details are required.');
        return;
      }
      finalJustification = 'N/A - Maintenance Request';
    } else if (type === 'upgrade') {
      if (!finalDescription || !finalJustification) {
        setErrorMsg('What to Upgrade list and Justifications are required.');
        return;
      }
    }

    const chosenAsset = selectedAssetId ? inventory.find((i) => i.id === selectedAssetId) : null;

    setErrorMsg(null);
    onSubmit({
      type,
      justification: finalJustification,
      description: finalDescription,
      taggedUserIds: taggedUsers.map((t) => t.userId),
      taggedUsers,
      assetId: chosenAsset ? chosenAsset.id : null,
      assetDeviceId: chosenAsset ? chosenAsset.device_id : null,
    });

    // Reset Form
    setType('hardware');
    setJustification('');
    setDescription('');
    setTaggedUsers([]);
    setSelectedAssetId('');
    onClose();
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content" onClick={(e) => e.stopPropagation()}>
        <div
          className="panel-header"
          style={{ padding: '1.0625rem 1.275rem', borderBottom: '0.0531rem solid var(--border-color)', margin: 0 }}
        >
          <h2 className="panel-title" style={{ fontSize: '1.15rem' }}>
            Raise Support Ticket
          </h2>
          <button
            id="btn-modal-close"
            className="btn btn-secondary"
            style={{ width: '1.7rem', height: '1.7rem', padding: 0, borderRadius: '50%' }}
            onClick={onClose}
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div style={{ padding: '1.275rem' }}>
            {errorMsg && (
              <div
                style={{
                  backgroundColor: 'rgba(244, 63, 94, 0.15)',
                  border: '0.0531rem solid rgba(244, 63, 94, 0.3)',
                  color: '#f43f5e',
                  padding: '0.5313rem 0.7438rem',
                  borderRadius: 'var(--radius-md)',
                  marginBottom: '0.85rem',
                  fontSize: '0.85rem',
                }}
              >
                {errorMsg}
              </div>
            )}

            {/* Type Category */}
            <div className="form-group">
              <label htmlFor="ticket-type-select" className="form-label">
                Issue Category
              </label>
              <select
                id="ticket-type-select"
                className="form-input"
                style={{ backgroundColor: 'var(--bg-primary)' }}
                value={type}
                onChange={(e) => setType(e.target.value as TicketType)}
              >
                {TICKET_TYPE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Conditional Fields Based on Type */}
            {(type === 'hardware' || type === 'software') && (
              <div className="form-group">
                <label htmlFor="ticket-description-input" className="form-label">
                  Details / Troubleshooting Specifics (type @ to tag users)
                </label>
                <UserMentionTextarea
                  id="ticket-description-input"
                  placeholder="Describe specific symptoms or details about this request... (use @ to tag a department member)"
                  value={description}
                  onChange={setDescription}
                  taggedUsers={taggedUsers}
                  onTaggedUsersChange={handleTaggedUsersChange}
                  availableUsers={availableForTagging}
                  required
                />
              </div>
            )}
            {type === 'email' && (
              <div className="form-group">
                <label htmlFor="ticket-description-input" className="form-label">
                  Email Issue Description (type @ to tag users)
                </label>
                <UserMentionTextarea
                  id="ticket-description-input"
                  minHeight="100px"
                  placeholder="Describe specific symptoms or details about this request..."
                  value={description}
                  onChange={setDescription}
                  taggedUsers={taggedUsers}
                  onTaggedUsersChange={handleTaggedUsersChange}
                  availableUsers={availableForTagging}
                  required
                />
              </div>
            )}

            {type === 'maintenance' && (
              <div className="form-group">
                <label htmlFor="ticket-description-input" className="form-label">
                  Maintenance Details (type @ to tag users)
                </label>
                <UserMentionTextarea
                  id="ticket-description-input"
                  minHeight="100px"
                  placeholder="Describe the maintenance or repair work needed..."
                  value={description}
                  onChange={setDescription}
                  taggedUsers={taggedUsers}
                  onTaggedUsersChange={handleTaggedUsersChange}
                  availableUsers={availableForTagging}
                  required
                />
              </div>
            )}

            {type === 'installation' && (
              <div className="form-group">
                <label htmlFor="ticket-description-input" className="form-label">
                  Software List (type @ to tag users)
                </label>
                <UserMentionTextarea
                  id="ticket-description-input"
                  placeholder="Enter one software per line..."
                  value={description}
                  onChange={setDescription}
                  taggedUsers={taggedUsers}
                  onTaggedUsersChange={handleTaggedUsersChange}
                  availableUsers={availableForTagging}
                  required
                />
              </div>
            )}

            {type === 'upgrade' && (
              <>
                <div className="form-group">
                  <label htmlFor="ticket-description-input" className="form-label">
                    What to Upgrade (List)
                  </label>
                  <UserMentionTextarea
                    id="ticket-description-input"
                    placeholder="Enter items to upgrade, one per line..."
                    value={description}
                    onChange={setDescription}
                    taggedUsers={taggedUsers}
                    onTaggedUsersChange={setTaggedUsers}
                    availableUsers={taggableUsers}
                    required
                  />
                </div>

                <div className="form-group">
                  <label htmlFor="ticket-justification-input" className="form-label">
                    Justifications
                  </label>
                  <textarea
                    id="ticket-justification-input"
                    className="form-input"
                    style={{ minHeight: '3.7188rem', resize: 'vertical' }}
                    placeholder="Why is this system upgrade required?"
                    value={justification}
                    onChange={(e) => setJustification(e.target.value)}
                    required
                  />
                </div>
              </>
            )}
            {type === 'others' && (
              <div className="form-group">
                <label htmlFor="ticket-description-input" className="form-label">
                  Other Issue Description (type @ to tag users)
                </label>
                <UserMentionTextarea
                  id="ticket-description-input"
                  minHeight="100px"
                  placeholder="Describe specific symptoms or details about this request..."
                  value={description}
                  onChange={setDescription}
                  taggedUsers={taggedUsers}
                  onTaggedUsersChange={handleTaggedUsersChange}
                  availableUsers={availableForTagging}
                  required
                />
              </div>
            )}

            {/* Optional Related Asset / Device Linkage */}
            {prioritizedAssets.length > 0 && (
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label htmlFor="ticket-asset-select" className="form-label">
                  Related IT Asset / Device (Optional)
                </label>
                <select
                  id="ticket-asset-select"
                  className="form-input"
                  style={{ backgroundColor: 'var(--bg-primary)' }}
                  value={selectedAssetId}
                  onChange={(e) => setSelectedAssetId(e.target.value)}
                >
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
          </div>

          <div
            style={{
              padding: '0.85rem 1.275rem',
              borderTop: '0.0531rem solid var(--border-color)',
              display: 'flex',
              justifyContent: 'flex-end',
              gap: '0.6375rem',
            }}
          >
            <button id="btn-modal-cancel" type="button" className="btn btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button id="btn-modal-submit" type="submit" className="btn btn-primary">
              Log Ticket
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
