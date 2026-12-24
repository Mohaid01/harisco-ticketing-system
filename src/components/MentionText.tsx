import React from 'react';

import type { TaggedUserRef } from '../types';

interface MentionTextProps {
  text: string;
  taggedUsers?: TaggedUserRef[];
}

/**
 * Renders ticket content with `@User Name` mentions highlighted as corporate pills.
 */
export const MentionText: React.FC<MentionTextProps> = ({ text, taggedUsers }) => {
  if (!text) return null;

  const names = [...new Set((taggedUsers || []).map((u) => u.userName).filter(Boolean))].sort(
    (a, b) => b.length - a.length
  );

  if (names.length === 0) {
    return <>{text}</>;
  }

  const tokens = names.map((n) => `@${n}`);
  const nodes: React.ReactNode[] = [];
  let cursor = 0;

  while (cursor < text.length) {
    let bestIndex = -1;
    let bestToken = '';

    for (const token of tokens) {
      const idx = text.indexOf(token, cursor);
      if (
        idx !== -1 &&
        (bestIndex === -1 || idx < bestIndex || (idx === bestIndex && token.length > bestToken.length))
      ) {
        bestIndex = idx;
        bestToken = token;
      }
    }

    if (bestIndex === -1) {
      nodes.push(<React.Fragment key={`txt-${cursor}`}>{text.slice(cursor)}</React.Fragment>);
      break;
    }

    if (bestIndex > cursor) {
      nodes.push(<React.Fragment key={`txt-${cursor}`}>{text.slice(cursor, bestIndex)}</React.Fragment>);
    }

    nodes.push(
      <span key={`tag-${bestIndex}`} className="ticket-mention-pill">
        {bestToken}
      </span>
    );
    cursor = bestIndex + bestToken.length;
  }

  return <>{nodes}</>;
};
