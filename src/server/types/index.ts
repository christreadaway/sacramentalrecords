// Sacramental Records Management System - Type Definitions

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

export type NotificationMethod = 'digital' | 'paper';

export interface Person {
  id: string;
  firstName: string;
  middleName?: string;
  lastName: string;
  maidenName?: string; // For married women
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

  // Baptism information (core identifier per Canon Law)
  baptismDate?: string;
  baptismPlace?: string;
  baptismChurch?: string;
  baptismChurchCity?: string;
  baptismParishId?: string; // If baptized at our parish or a known parish
  baptismMinister?: string;
  baptismMinisterType?: MinisterType;
  baptismSponsors?: string; // Godparents
  baptismEntryNumber?: string;

  // If baptized in another denomination
  otherDenomination?: string;
  otherDenominationChurch?: string;
  otherDenominationDate?: string;
  professionOfFaithDate?: string;

  // Is this person's baptismal record maintained here?
  isBaptizedHere: boolean;

  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SacramentalEvent {
  id: string;
  personId: string;
  sacramentType: SacramentType;
  date: string;
  church: string;
  churchCity?: string;
  parishId?: string;
  minister: string;
  ministerType: MinisterType;
  entryNumber: string;

  // Type-specific fields stored as JSON
  details: SacramentDetails;

  remarks?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SacramentDetails {
  // First Communion
  age?: number;
  residence?: string;

  // Confirmation
  confirmationName?: string;
  sponsor?: string;
  bishopName?: string;

  // Marriage
  spouseId?: string;
  spouseName?: string;
  marriageType?: MarriageType;
  witnesses?: string;
  includedMass?: boolean;
  dispensationDetails?: string;

  // Annulment annotation
  annulmentDate?: string;
  tribunalReference?: string;

  // Death
  deathDate?: string;
  burialDate?: string;
  burialPlace?: string;

  // General
  sponsors?: string;
  godparents?: string;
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

export type UserRole = 'secretary' | 'admin' | 'pastor';

export interface User {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: UserRole;
  parishId: string;
  parishName?: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export type RecordRequestStatus = 'pending' | 'fulfilled' | 'denied' | 'cancelled';

export interface RecordRequest {
  id: string;
  requestingUserId: string;
  requestingParishId: string;
  requestingParishName?: string;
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
  createdAt: string;
  updatedAt: string;
}

export type InvitationStatus = 'pending' | 'accepted' | 'expired';

export interface Invitation {
  id: string;
  invitingUserId: string;
  invitingParishId: string;
  invitedEmail: string;
  invitedParishName?: string;
  invitedParishCity?: string;
  invitedParishState?: string;
  token: string;
  status: InvitationStatus;
  message?: string;
  createdAt: string;
  expiresAt: string;
}

export interface Notification {
  id: string;
  sendingParishId: string;
  receivingParishId?: string;
  receivingParishName?: string; // For parishes not on platform
  personId: string;
  sacramentalEventId: string;
  sacramentType: SacramentType;
  eventDate: string;
  eventDetails: string;
  status: NotificationStatus;
  method: NotificationMethod;
  dateSent?: string;
  dateReceived?: string;
  dateRecorded?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AuditLog {
  id: string;
  entityType: 'person' | 'sacramental_event' | 'notification' | 'parish';
  entityId: string;
  action: 'create' | 'update' | 'annotate';
  previousValue?: string; // JSON stringified
  newValue: string; // JSON stringified
  userId?: string;
  createdAt: string;
}

// API Request/Response types
export interface CreatePersonRequest {
  firstName: string;
  middleName?: string;
  lastName: string;
  maidenName?: string;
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
  otherDenomination?: string;
  otherDenominationChurch?: string;
  otherDenominationDate?: string;
  professionOfFaithDate?: string;
  isBaptizedHere: boolean;
  notes?: string;
}

export interface CreateSacramentRequest {
  personId: string;
  sacramentType: SacramentType;
  date: string;
  church: string;
  churchCity?: string;
  parishId?: string;
  minister: string;
  ministerType: MinisterType;
  details: SacramentDetails;
  remarks?: string;
}

export interface BatchImportRow {
  firstName: string;
  middleName?: string;
  lastName: string;
  dateOfBirth: string;
  placeOfBirth?: string;
  fatherName?: string;
  motherMaidenName?: string;
  baptismDate?: string;
  baptismChurch?: string;
  baptismChurchCity?: string;
  residence?: string;
  sacramentDate: string;
  sponsor?: string;
  confirmationName?: string;
}

export interface DashboardStats {
  totalPersons: number;
  recentEntries: SacramentalEvent[];
  pendingOutgoingNotifications: Notification[];
  pendingIncomingNotifications: Notification[];
  upcomingEvents: any[]; // Future expansion
}

export interface RegisterEntry {
  entryNumber: string;
  person: Person;
  event: SacramentalEvent;
  remarks: string;
}

export interface SearchResult {
  person: Person;
  events: SacramentalEvent[];
  matchType: 'exact' | 'partial';
}
