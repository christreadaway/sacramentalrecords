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

export interface Person {
  id: string;
  firstName: string;
  middleName?: string;
  lastName: string;
  maidenName?: string;
  confirmationName?: string;
  dateOfBirth: string;
  placeOfBirth: string;
  fatherName: string;
  motherMaidenName: string;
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
  responseData?: any;
  fulfilledByUserId?: string;
  fulfillerName?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Invitation {
  id: string;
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

export interface Notification {
  id: string;
  sendingParishId: string;
  sendingParishName?: string;
  receivingParishId?: string;
  receivingParishName?: string;
  personId: string;
  personName?: string;
  personDob?: string;
  personBaptismDate?: string;
  personBaptismChurch?: string;
  sacramentalEventId: string;
  sacramentType: SacramentType;
  eventDate: string;
  eventDetails: any;
  status: NotificationStatus;
  method: 'digital' | 'paper';
  dateSent?: string;
  dateReceived?: string;
  dateRecorded?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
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
  dateOfBirth: string;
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
  dateOfBirth: string;
  baptismDate?: string;
  baptismChurch?: string;
}

export interface PaginatedResponse<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
}

export const SACRAMENT_LABELS: Record<SacramentType, string> = {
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

export const STATUS_LABELS: Record<NotificationStatus, string> = {
  pending: 'Pending',
  sent: 'Sent',
  received: 'Received',
  recorded: 'Recorded',
};
