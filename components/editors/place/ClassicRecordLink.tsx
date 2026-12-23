import React from 'react';
import { EntityLink } from '@/components/common/EntityLink';
import type { RecordLink } from '../record/RecordLink';

/** A record's name as the laptop form's link, for a part that has both looks. The page's own is `RecordLink`. */
export const ClassicRecordLink: typeof RecordLink = ({ type, id, onNavigate, children }) => (
  <EntityLink entityType={type} entityId={id} label={children} onNavigate={onNavigate} />
);
