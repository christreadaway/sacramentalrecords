// Plain-language wording for notices to other parishes, shared by the list, the detail
// page and the header badge.
import type { Notification, NotificationDirection, NotificationStatus } from '../../types';

/** Status as the secretary should read it, depending on which side of the notice we are. */
export function noticeStatusLabel(status: NotificationStatus | string, direction: NotificationDirection): string {
  if (direction === 'incoming') {
    switch (status) {
      case 'sent':
        return 'New';
      case 'received':
        return 'Received';
      case 'recorded':
        return 'Written in baptismal register';
      default:
        return 'Waiting to be sent';
    }
  }
  switch (status) {
    case 'pending':
      return 'Waiting to be sent';
    case 'sent':
      return 'Sent';
    case 'received':
      return 'Received';
    case 'recorded':
      return 'Written in baptismal register';
    default:
      return String(status);
  }
}

export const NOTICE_STATUS_OPTIONS: { value: NotificationStatus; label: string }[] = [
  { value: 'pending', label: 'Waiting to be sent' },
  { value: 'sent', label: 'Sent' },
  { value: 'received', label: 'Received' },
  { value: 'recorded', label: 'Written in baptismal register' },
];

/** Badge colour classes from index.css */
export function noticeBadgeClass(status: string): string {
  return ['pending', 'sent', 'received', 'recorded'].includes(status) ? `badge badge-${status}` : 'badge bg-gray-100 text-gray-800';
}

/** Older servers do not send `direction`: work it out from the sending parish. */
export function noticeDirection(n: Pick<Notification, 'direction' | 'sendingParishId'>, ourParishId?: string | null): NotificationDirection {
  if (n.direction === 'outgoing' || n.direction === 'incoming') return n.direction;
  return ourParishId && n.sendingParishId === ourParishId ? 'outgoing' : 'incoming';
}

/** Name of the person the notice is about, wherever the server put it. */
export function noticePersonName(n: Pick<Notification, 'personName' | 'eventDetails'>): string {
  const d = n.eventDetails || {};
  return (
    d.personName ||
    n.personName ||
    [d.firstName, d.middleName, d.lastName].filter(Boolean).join(' ') ||
    'Name not given'
  );
}

/** Tell the header badge (and anything else listening) that notice counts may have changed. */
export const NOTIFICATIONS_CHANGED_EVENT = 'srms:notifications-changed';
export function announceNotificationsChanged() {
  window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED_EVENT));
}
