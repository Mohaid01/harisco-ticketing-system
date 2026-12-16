import { AtSign, X } from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import type { AppUser, TaggedUserRef } from '../types';

import { formatEmployeeCode } from '../utils';

interface UserMentionTextareaProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  taggedUsers: TaggedUserRef[];
  onTaggedUsersChange: (users: TaggedUserRef[]) => void;
  availableUsers: AppUser[];
  placeholder?: string;
  minHeight?: string;
  required?: boolean;
}

/**
 * Textarea with inline `@` user mention autocomplete and a quick tag-user picker.
 * The quick-picker dropdown renders via portal outside the modal so it never clips
 * or forces the modal to scroll. The inline @-mention dropdown stays relative to
 * the textarea but uses a high z-index.
 */
export const UserMentionTextarea: React.FC<UserMentionTextareaProps> = ({
  id,
  value,
  onChange,
  taggedUsers,
  onTaggedUsersChange,
  availableUsers,
  placeholder,
  minHeight = '5.3125rem',
  required = false,
}) => {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [mentionStartIndex, setMentionStartIndex] = useState<number>(-1);
  const [highlightIndex, setHighlightIndex] = useState<number>(0);
  const [pickerOpen, setPickerOpen] = useState<boolean>(false);
  const [pickerSearch, setPickerSearch] = useState<string>('');
  const [pickerPosition, setPickerPosition] = useState<{ x: number; y: number } | null>(null);

  // Close picker when clicking outside the portal dropdown (any click not on the toggle button)
  useEffect(() => {
    if (!pickerOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      const btn = document.querySelector('#btn-tag-user-picker');
      if (btn && !btn.contains(target)) {
        setPickerOpen(false);
        setPickerPosition(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [pickerOpen]);

  const filteredMentionUsers = useMemo(() => {
    const q = (mentionQuery ?? '').toLowerCase().trim();
    return availableUsers
      .filter((u) => {
        if (!q) return true;
        return (
          u.name.toLowerCase().includes(q) ||
          (u.username || '').toLowerCase().includes(q) ||
          (u.department || '').toLowerCase().includes(q)
        );
      })
      .slice(0, 8);
  }, [availableUsers, mentionQuery]);

  const filteredPickerUsers = useMemo(() => {
    const q = pickerSearch.toLowerCase().trim();
    return availableUsers.filter((u) => {
      if (taggedUsers.some((t) => t.userId === u.id)) return false;
      if (!q) return true;
      return (
        u.name.toLowerCase().includes(q) ||
        (u.username || '').toLowerCase().includes(q) ||
        (u.department || '').toLowerCase().includes(q)
      );
    });
  }, [availableUsers, pickerSearch, taggedUsers]);

  const addTaggedUser = (user: AppUser) => {
    if (!taggedUsers.some((t) => t.userId === user.id)) {
      onTaggedUsersChange([
        ...taggedUsers,
        {
          userId: user.id,
          userName: user.name,
          userUsername: user.username,
        },
      ]);
    }
  };

  const handleSelectMention = (user: AppUser) => {
    const cursorPos = textareaRef.current?.selectionStart ?? value.length;
    if (mentionStartIndex >= 0) {
      const before = value.slice(0, mentionStartIndex);
      const after = value.slice(cursorPos);
      const inserted = `@${user.name} `;
      const nextValue = `${before}${inserted}${after}`;
      onChange(nextValue);

      requestAnimationFrame(() => {
        if (textareaRef.current) {
          const nextCursor = before.length + inserted.length;
          textareaRef.current.focus();
          textareaRef.current.setSelectionRange(nextCursor, nextCursor);
        }
      });
    }
    addTaggedUser(user);
    setMentionQuery(null);
    setMentionStartIndex(-1);
  };

  const handlePickerSelect = (user: AppUser) => {
    addTaggedUser(user);
    const tagToken = `@${user.name}`;
    if (!value.includes(tagToken)) {
      const separator = value.trim().length > 0 && !value.endsWith(' ') && !value.endsWith('\n') ? ' ' : '';
      onChange(`${value}${separator}${tagToken} `);
    }
    setPickerSearch('');
    setPickerOpen(false);
    setPickerPosition(null);
  };

  const handleRemoveTag = (userId: string) => {
    onTaggedUsersChange(taggedUsers.filter((t) => t.userId === userId));
  };

  const handleTextareaChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const nextVal = e.target.value;
    const cursorPos = e.target.selectionStart ?? nextVal.length;
    onChange(nextVal);

    const textBeforeCursor = nextVal.slice(0, cursorPos);
    const match = textBeforeCursor.match(/(^|\s)@([^\s@]*)$/);
    if (match) {
      const atIndex = textBeforeCursor.lastIndexOf('@');
      setMentionStartIndex(atIndex);
      setMentionQuery(match[2]);
      setHighlightIndex(0);
    } else {
      setMentionQuery(null);
      setMentionStartIndex(-1);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (mentionQuery !== null && filteredMentionUsers.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setHighlightIndex((prev) => (prev + 1) % filteredMentionUsers.length);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setHighlightIndex((prev) => (prev - 1 + filteredMentionUsers.length) % filteredMentionUsers.length);
      } else if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        handleSelectMention(filteredMentionUsers[highlightIndex] || filteredMentionUsers[0]);
      } else if (e.key === 'Escape') {
        setMentionQuery(null);
        setMentionStartIndex(-1);
      }
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
      <div style={{ position: 'relative' }}>
        <textarea
          ref={textareaRef}
          id={id}
          className="form-input"
          style={{ minHeight, resize: 'vertical' }}
          placeholder={placeholder}
          value={value}
          onChange={handleTextareaChange}
          onKeyDown={handleKeyDown}
          onBlur={() => setTimeout(() => setMentionQuery(null), 150)}
          required={required}
        />

        {mentionQuery !== null && filteredMentionUsers.length > 0 && (
          <div className="ticket-mention-dropdown">
            {filteredMentionUsers.map((u, idx) => (
              <div
                key={u.id}
                className={`ticket-mention-option ${idx === highlightIndex ? 'active' : ''}`}
                onMouseDown={(e) => {
                  e.preventDefault();
                  handleSelectMention(u);
                }}
              >
                <span>
                  <strong>{u.name}</strong>{' '}
                  <span style={{ color: 'var(--text-secondary)', fontSize: '0.76rem' }}>
                    ({formatEmployeeCode(u.username || u.id)})
                  </span>
                </span>
                {u.department && (
                  <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{u.department}</span>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Tagged Users Chip Bar + Quick Picker */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: '0.35rem',
        }}
      >
        {availableUsers.length > 0 && (
          <div style={{ position: 'relative' }}>
            <button
              id="btn-tag-user-picker"
              type="button"
              className="btn btn-secondary"
              style={{ padding: '0.24rem 0.55rem', fontSize: '0.75rem' }}
              onClick={(e) => {
                const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                setPickerPosition({ x: rect.left, y: rect.bottom + 4 });
                setPickerOpen((prev) => !prev);
              }}
            >
              <AtSign size={12} />
              Tag User (On Behalf Of)
            </button>

            {pickerOpen &&
              pickerPosition &&
              createPortal(
                <div
                  className="ticket-mention-dropdown"
                  style={{
                    position: 'fixed',
                    zIndex: 1200,
                    left: pickerPosition.x,
                    top: pickerPosition.y,
                    maxWidth: '260px',
                    padding: '0.35rem',
                  }}
                >
                  <input
                    type="text"
                    className="form-input"
                    style={{ height: '32px', fontSize: '0.8rem', marginBottom: '0.3rem' }}
                    placeholder="Search user name or code..."
                    value={pickerSearch}
                    onChange={(e) => setPickerSearch(e.target.value)}
                    autoFocus
                  />
                  <div style={{ maxHeight: '9rem', overflowY: 'auto' }}>
                    {filteredPickerUsers.length === 0 ? (
                      <div style={{ padding: '0.45rem', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                        No matching users available.
                      </div>
                    ) : (
                      filteredPickerUsers.slice(0, 12).map((u) => (
                        <div
                          key={u.id}
                          className="ticket-mention-option"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            handlePickerSelect(u);
                            setPickerOpen(false);
                            setPickerPosition(null);
                          }}
                        >
                          <span>
                            {u.name}{' '}
                            <span style={{ color: 'var(--text-secondary)', fontSize: '0.74rem' }}>
                              ({formatEmployeeCode(u.username || u.id)})
                            </span>
                          </span>
                          {u.department && (
                            <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{u.department}</span>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </div>,
                document.body
              )}
          </div>
        )}

        {taggedUsers.map((tag) => (
          <span key={tag.userId} className="ticket-mention-pill">
            @{tag.userName}
            <button
              type="button"
              aria-label={`Remove tag ${tag.userName}`}
              style={{
                background: 'none',
                border: 'none',
                color: 'inherit',
                cursor: 'pointer',
                padding: 0,
                display: 'inline-flex',
                alignItems: 'center',
              }}
              onClick={() => handleRemoveTag(tag.userId)}
            >
              <X size={11} />
            </button>
          </span>
        ))}
      </div>
    </div>
  );
};
