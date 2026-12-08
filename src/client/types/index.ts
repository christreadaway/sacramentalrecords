// Client-side type definitions

export type SacramentType =
  | 'baptism'
  | 'first_communion'
  | 'confirmation'
  | 'marriage'
  | 'death'
  | 'profession_of_faith';

export type MinisterType = 'priest' | 'deacon' | 'bishop';

export type MarriageType = 'standard' | 'with_dispensation' | 'convalidation';

export type NotificationStatus = 'pending' | 'sent' | 'received' | 'recorded';

/** Notices can also be about a declaration of nullity, which is not a register entry type. */
export type NotificationSacramentType = SacramentType | 'annulment';

export type NotificationDirection = 'outgoing' | 'incoming';

export type UserRole = 'secretary' | 'admin' | 'pastor';

export interface Person {
  id: string;
  firstName: string;
  middleName?: string;
  lastName: string;
  maidenName?: string;
  confirmationName?: string;
  // Nullable: historical books and death/marriage entries often lack them
  dateOfBirth?: string | null;
  placeOfBirth?: string | null;
  fatherName?: string | null;
  motherMaidenName?: string | null;
  currentAddress?: string;
  city?: string;
  state?: string;
  zipCode?: string;
  phone?: string;
  email?: string;
  baptismDate?: string;
  baptismPlace?: string;
  baptismChurch?: string;
  baptismChurchCity?: string;
  baptismParishId?: string;
  baptismMinister?: string;
  baptismMinisterType?: MinisterType;
  baptismSponsors?: string;
  baptismEntryNumber?: string;
  otherDenomination?: string;
  otherDenominationChurch?: string;
  otherDenominationDate?: string;
  professionOfFaithDate?: string;
  isBaptizedHere: boolean;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SacramentalEvent {
  id: string;
  personId: string;
  personName?: string;
  sacramentType: SacramentType;
  date: string;
  church: string;
  churchCity?: string;
  parishId?: string;
  minister: string;
  ministerType: MinisterType;
  entryNumber: string;
  details: SacramentDetails;
  remarks?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SacramentDetails {
  age?: number;
  residence?: string;
  confirmationName?: string;
  sponsor?: string;
  sponsors?: string;
  bishopName?: string;
  spouseId?: string;
  spouseName?: string;
  marriageType?: MarriageType;
  witnesses?: string;
  includedMass?: boolean;
  dispensationDetails?: string;
  annulmentDate?: string;
  tribunalReference?: string;
  deathDate?: string;
  burialDate?: string;
  burialPlace?: string;
}

export interface Parish {
  id: string;
  name: string;
  diocese: string;
  address: string;
  city: string;
  state: string;
  zipCode: string;
  phone?: string;
  email?: string;
  domain?: string;
  isOnPlatform: boolean;
  createdAt: string;
  updatedAt: string;
}

export type RecordRequestStatus = 'pending' | 'fulfilled' | 'denied' | 'cancelled';

export interface RecordRequest {
  id: string;
  requestingUserId: string;
  requestingParishId: string;
  requestingParishName?: string;
  requestingParishCity?: string;
  requestingParishState?: string;
  requestingParishEmail?: string;
  requesterName?: string;
  requesterEmail?: string;
  targetParishId?: string;
  targetParishName?: string;
  targetParishCity?: string;
  targetParishState?: string;
  personFirstName: string;
  personLastName: string;
  personDob?: string;
  sacramentType: SacramentType;
  requestNotes?: string;
  status: RecordRequestStatus;
  responseNotes?: string;
  responseData?: RecordResponseData | null;
  fulfilledByUserId?: string;
  fulfillerName?: string;
  createdAt: string;
  updatedAt: string;
}

/** What a parish sends back when it fulfills a record request. */
export interface RecordResponseData {
  sacramentType?: string;
  date?: string;
  church?: string;
  minister?: string;
  entryNumber?: string;
  notations?: string;
  [key: string]: any;
}

/** An invitation for another parish to join (record requests page). */
export interface Invitation {
  id: string;
  kind?: 'parish' | 'staff';
  role?: UserRole | null;
  inviterName: string;
  invitedEmail: string;
  invitedParishName?: string;
  invitedParishCity?: string;
  invitedParishState?: string;
  status: 'pending' | 'accepted' | 'expired';
  message?: string;
  token: string;
  registrationLink: string;
  createdAt: string;
  expiresAt: string;
}

/** Snapshot of the person and the sacrament, stored with the notice when it was created. */
export interface NotificationEventDetails {
  personName?: string;
  firstName?: string;
  middleName?: string | null;
  lastName?: string;
  dateOfBirth?: string | null;
  fatherName?: string | null;
  motherMaidenName?: string | null;
  baptismDate?: string | null;
  baptismChurch?: string | null;
  baptismChurchCity?: string | null;
  baptismEntryNumber?: string | null;
  sacramentType?: string;
  date?: string;
  church?: string | null;
  churchCity?: string | null;
  minister?: string | null;
  entryNumber?: string | null;
  spouseName?: string | null;
  annulmentDate?: string | null;
  tribunalReference?: string | null;
  [key: string]: any;
}

export interface Notification {
  id: string;
  /** 'outgoing' when our parish sent it. Older servers omit it: compare sendingParishId with our parish. */
  direction?: NotificationDirection;
  sendingParishId: string | null;
  sendingParishName?: string | null;
  sendingParishAddress?: string | null;
  sendingParishCity?: string | null;
  sendingParishState?: string | null;
  receivingParishId?: string | null;
  receivingParishName?: string | null;
  /** The person in the SENDING parish. Null for incoming notices. */
  personId: string | null;
  personName?: string | null;
  personDob?: string | null;
  personBaptismDate?: string | null;
  personBaptismChurch?: string | null;
  /** The baptismal record in the RECEIVING parish the notation was written on. */
  receivingPersonId?: string | null;
  sacramentalEventId: string | null;
  sacramentType: NotificationSacramentType;
  eventDate: string;
  eventDetails: NotificationEventDetails;
  status: NotificationStatus;
  method: 'digital' | 'paper';
  dateSent?: string | null;
  dateReceived?: string | null;
  dateRecorded?: string | null;
  notes?: string | null;
  createdAt: string;
  updatedAt: string;
}

/** GET /api/notifications/pending-count */
export interface PendingNotificationCounts {
  /** Ours, waiting to be sent */
  outgoing: number;
  /** Sent to us, waiting to be received or recorded */
  incoming: number;
}

export interface DashboardStats {
  parish: { id: string; name: string; diocese: string } | null;
  totalPersons: number;
  eventCounts: Record<string, number>;
  recentEntries: SacramentalEvent[];
  pendingOutgoingNotifications: Notification[];
  pendingIncomingNotifications: Notification[];
  monthlyStats: { month: string; sacrament_type: string; count: number }[];
}

export interface RegisterEntry {
  entryNumber: string;
  eventId: string;
  personId: string;
  date: string;
  personName: string;
  dateOfBirth: string | null;
  placeOfBirth?: string;
  fatherName?: string;
  motherMaidenName?: string;
  minister: string;
  ministerType: MinisterType;
  church: string;
  remarks?: string;
  details: SacramentDetails;
  subsequentSacraments?: { type: SacramentType; date: string; church: string }[];
  // Type-specific fields
  sponsors?: string;
  age?: number;
  baptismDate?: string;
  baptismChurch?: string;
  residence?: string;
  confirmationName?: string;
  sponsor?: string;
  spouseName?: string;
  marriageType?: MarriageType;
  witnesses?: string;
  dispensationDetails?: string;
}

export interface QuickSearchResult {
  id: string;
  name: string;
  dateOfBirth?: string | null;
  baptismDate?: string;
  baptismChurch?: string;
}

export interface PaginatedResponse<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
}

// Indexable by any string (e.g. 'annulment' on notices); unknown keys give undefined.
// Prefer sacramentLabel() from components/ui, which also covers 'annulment'.
export const SACRAMENT_LABELS: Record<SacramentType, string> & { [key: string]: string | undefined } = {
  baptism: 'Baptism',
  first_communion: 'First Communion',
  confirmation: 'Confirmation',
  marriage: 'Marriage',
  death: 'Death',
  profession_of_faith: 'Profession of Faith',
};

export const MINISTER_LABELS: Record<MinisterType, string> = {
  priest: 'Priest',
  deacon: 'Deacon',
  bishop: 'Bishop',
};

/** Plain-language notice status, used everywhere a status badge is shown. */
export const STATUS_LABELS: Record<NotificationStatus, string> = {
  pending: 'Waiting to be sent',
  sent: 'Sent',
  received: 'Received',
  recorded: 'Written in baptismal register',
};

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Administrator',
  secretary: 'Secretary',
  pastor: 'Pastor',
};

// ---------------------------------------------------------------- signed-in user

export interface AuthUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: UserRole;
  parishId: string;
  parishName?: string;
}

export interface AuthParish {
  id: string;
  name: string;
  diocese?: string;
  domain?: string;
  city?: string;
  state?: string;
}

/** GET /api/auth/check-domain/:domain */
export interface DomainCheck {
  claimed: boolean;
  parishName?: string;
  /** gmail.com and the like: fine to use, but never identifies a parish */
  publicDomain?: boolean;
}

/** GET /api/auth/invitation/:token */
export interface InvitationInfo {
  kind: 'parish' | 'staff';
  invitingParishName: string;
  invitedEmail: string;
  invitedParishName?: string | null;
  invitedParishCity?: string | null;
  role?: UserRole | null;
  message?: string | null;
}

// ---------------------------------------------------------------- staff and parish administration

/** GET /api/staff */
export interface StaffMember {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: UserRole;
  isActive: boolean;
  createdAt: string;
}

/** POST /api/staff/invitations and GET /api/staff/invitations */
export interface StaffInvitation {
  id: string;
  token?: string;
  invitedEmail: string;
  role: UserRole;
  status?: 'pending' | 'accepted' | 'expired' | 'revoked' | string;
  expiresAt: string;
  createdAt?: string;
  /** Relative (/register?invitation=...) or absolute link to send to the new staff member */
  registrationLink?: string | null;
  inviterName?: string;
  invitedBy?: string | null;
}

/** GET /api/admin/backup/status */
export interface BackupStatus {
  lastBackupAt: string | null;
  daysSinceBackup: number | null;
  backupRecommended: boolean;
  /** Days between reminders */
  reminderDays?: number;
  /** Copies the server makes by itself on the same computer */
  lastAutomaticBackupAt?: string | null;
}

/** GET /api/logs/info */
export interface ServerInfo {
  appVersion?: string;
  schemaVersion?: number;
  databaseSchemaVersion?: number;
  node?: string;
  platform?: string;
  serverTime?: string;
  uptimeSeconds?: number;
  [key: string]: unknown;
}
