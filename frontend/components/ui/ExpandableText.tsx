'use client';

import React, { useState } from 'react';
import { cn } from '@/lib/utils/cn';

export interface ExpandableTextProps {
  text: string;
  maxLength?: number;
  className?: string;
}

export function ExpandableText({ text, maxLength = 55, className }: ExpandableTextProps) {
  const [expanded, setExpanded] = useState(false);

  if (!text) return null;

  const needsTruncation = text.length > maxLength;
  const displayText =
    expanded || !needsTruncation ? text : `${text.slice(0, maxLength).trimEnd()}...`;

  return (
    <span className={cn('whitespace-pre-wrap break-words', className)}>
      {displayText}
      {needsTruncation && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setExpanded((prev) => !prev);
          }}
          className="ml-1 inline font-medium text-blue-600 hover:text-blue-800 hover:underline cursor-pointer"
        >
          {expanded ? 'Show less' : 'See more'}
        </button>
      )}
    </span>
  );
}

