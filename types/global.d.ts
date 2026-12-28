type ActionResponse<T = null> = {
  success: boolean;
  data?: T;
  error?: {
    message: string;
    details?: Record<string, string[]>;
  };
  status?: number;
  total?: number;
};

type SuccessResponse<T = null> = ActionResponse<T> & { success: true };
type ErrorResponse = ActionResponse<undefined> & { success: false };

type APIErrorResponse = NextResponse<ErrorResponse>;
type APIResponse<T = null> = NextResponse<SuccessResponse<T> | ErrorResponse>;

interface User {
  _id: string;
  firstname: string;
  lastname: string;
  username: string;
  name: string;
  email: string;
  role: Role;
  accountRole?: Role;
  activeProfile?: "ADMIN" | "AGENT";
  profileImage?: string;
  phone?: string;
  isActive?: boolean;
  twoFactorEnabled: boolean;
  twoFactorSecret?: string;
}

interface RouteParams {
  params: Promise<Record<string, string>>;
  searchParams: Promise<Record<string, string>>;
}

interface PaginatedSearchParams {
  page?: number;
  pageSize?: number;
  query?: string;
  filter?: string;
  sort?: string;
  today?: boolean;
  tomorrow?: boolean;
}

type ListingPipelineStatus =
  | "DRAFT"
  | "PENDING_VALIDATION"
  | "PHOTO_VISIT_PENDING"
  | "ACTIVE"
  | "UNDER_NEGOTIATION"
  | "CLOSING"
  | "SOLD"
  | "ARCHIVED";

interface Listing {
  _id: string;
  title?: string;
  referenceCode?: string; // VA-0001 — assigned on validation
  referenceGeneratedAt?: Date;
  slug?: string;

  description: string;

  price: number;
  priceLabel?: string; // ex: "80 000 DA / mois"
  offeredPrice?: number;

  pipelineStatus: ListingPipelineStatus;
  status: "En Vente" | "En Location" | "Vendu" | "Loué" | "Retiré";

  keyAvailable?: boolean;
  blockedUntil?: Date;
  blockedForClient?: string;
  photoVisitScheduledAt?: Date;
  photoVisitCompletedAt?: Date;
  photoVisitNotes?: string;
  sellerMotivation?: "LOW" | "MEDIUM" | "HIGH";
  listingAgentEvalPrice?: number;

  propertyType:
    | "Appartement"
    | "Maison"
    | "Villa"
    | "Studio"
    | "Terrain"
    | "Commercial"
    | "Duplex"
    | "Hangar"
    | "Penthouse"
    | "Local Commercial"
    | "Autre";
  propertyTypeCustom?: string;

  location: {
    city: string;
    district?: string;
    address?: string;
    coordinates?: {
      lat: number;
      lng: number;
    };
  };

  features: {
    bedrooms: number;
    layoutNotation?: "F" | "T";
    roomCount?: number;
    bathrooms: number;
    area: number; // m²
    facade?: number;
    etage?: number;
    nombreEtages?: number;
    furnished?: boolean;
    parking?: boolean;
    balcony?: boolean;
    garden?: boolean;
    pool?: boolean;
    elevator?: boolean;
  };

  evaluation?: {
    positives?: string[];
    negatives?: string[];
    idealBuyerType?: string;
    priceQualityOpinion?: string;
    finalScore?: number; // 0 → 10
    evaluatedBy?: string;
    evaluatedAt?: Date;
  };

  images?: Array<{
    url: string;
    isPublic: boolean;
  }>;
  documents?: Array<{
    _id?: string;
    publicId: string;
    url: string;
    secureUrl?: string;
    originalFilename?: string;
    format?: string;
    resourceType?: string;
    bytes?: number;
    uploadedBy?: string;
    uploadedAt?: string | Date;
  }>;
  coverImage?: string;

  sellerClient?: {
    _id: string;
    firstName?: string;
    lastName?: string;
    phone?: string;
    email?: string;
  } | null;
  agent?: {
    _id: string;
    firstname: string;
    lastname: string;
    name?: string;
    email?: string;
    phone?: string;
  };
  isPublished: boolean;
  publishedAt?: Date;
  publicationRequested?: boolean;
  publicationRequestedAt?: Date;
  publicationRequestedBy?: string;
  isPublishedOnSocials?: boolean;

  isValidated: boolean;
  validationStatus?: "NEUTRAL" | "APPROVED" | "VALIDATED";
  validatedAt?: Date;
  validatedBy?: string;

  archived?: boolean;
  archivedAt?: Date;
  hasPendingArchiveRequest?: boolean;
  canCancelPendingArchiveRequest?: boolean;

  views: number;
  likes: number;
  isFeatured: boolean;
  isPremium: boolean;
  isFastTrack?: boolean;
  fastTrackReason?: string;
  fastTrackAt?: string | Date;
  createdAt: Date;
  updatedAt: Date;
}

interface Client {
  _id: string;

  referenceCode: string; // BUY-00032
  profileKind?: "INDIVIDUAL" | "BROKER";
  type: "BUYER" | "SELLER" | "RENTER" | "INVESTOR" | "INTERMEDIARY";

  firstName?: string;
  lastName?: string;
  phone: string;
  phone2?: string;
  phoneKeys?: string[];
  email?: string;
  address?: string;
  documentIdentity?: import("@/lib/documents/form-values").DocumentIdentity;
  identityDocuments?: Array<{
    _id?: string;
    publicId: string;
    url: string;
    secureUrl?: string;
    originalFilename?: string;
    format?: string;
    resourceType?: string;
    bytes?: number;
    uploadedBy?: string;
    uploadedAt?: string | Date;
  }>;

  budgetMin?: number;
  budgetMax?: number;
  priceCurrency?: "DZD" | "EUR" | "USD";
  wantedArea?: number;
  wantedAreaMin?: number;
  city?: string;
  wantedPropertyType?: string;
  wantedLayoutNotation?: "F" | "T";
  rooms?: number;
  roomsMax?: number;
  furnished?: boolean;
  floorMin?: number;
  floorMax?: number;
  preferredLocation?: string;

  extraNotes?: string;
  leadSource?: import("@/constants/values").LeadSource;
  leadSourceDetails?: string;

  qualificationStatus:
    | "NEUTRAL"
    | "NEW"
    | "QUALIFIED"
    | "WARM"
    | "HOT"
    | "COLD"
    | "NO_RESPONSE"
    | "NOT_RELEVANT"
    | "ARCHIVED";
  qualificationNotes?: string;

  pipelineStage: string;
  clientTemperature?: string;
  phase1Notes?: string;
  phase2Agent?: string;
  phase2Notes?: string;
  lastContactedAt?: string | Date;
  isFastTrack?: boolean;
  fastTrackReason?: string;
  fastTrackAt?: string | Date;

  createdBy: Schema.Types.ObjectId; // Agent / Assistant
  assignedAgent?: Schema.Types.ObjectId;

  archived: boolean;
  archivedAt?: Date;
  archiveReason?: string;
  archiveRequestedBy?: Pick<
    User,
    "_id" | "firstname" | "lastname" | "role"
  >;
  hasPendingArchiveRequest?: boolean;
  canCancelPendingArchiveRequest?: boolean;
  /** In the clients list: the client's demands, the most advanced open one first. */
  demands?: ClientDemandSummary[];

  createdAt: Date;
  updatedAt: Date;
}

interface ClientDemandSummary {
  _id: string;
  type: "BUYER" | "RENTER" | "INVESTOR";
  status: import("@/constants/demands").DemandStatus;
  budgetMin?: number;
  budgetMax?: number;
  priceCurrency?: "DZD" | "EUR" | "USD";
  city?: string;
  preferredLocation?: string;
  wantedPropertyType?: string;
  wantedLayoutNotation?: "F" | "T";
  rooms?: number;
  roomsMax?: number;
  wantedArea?: number;
  wantedAreaMin?: number;
  furnished?: boolean;
  floorMin?: number;
  floorMax?: number;
  notes?: string;
  /** An open negotiation on this demand, if any. */
  openNegotiationId?: string;
}

interface FollowUp {
  _id?: string;
  listing: Schema.Types.ObjectId;
  client: Schema.Types.ObjectId;
  demand?: string;
  agent?: Schema.Types.ObjectId;
  type: "COLD" | "WARM" | "HOT" | "CUSTOM";
  context?: "CLIENT" | "LISTING";
  title?: string;
  note?: string;
  reminderAt?: Date;
  channel?: "CALL" | "WHATSAPP" | "EMAIL" | "VISIT";
  status?: "PENDING" | "DONE" | "OVERDUE" | "CANCELLED";
  completedAt?: Date;
  cancelledAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

interface Message {
  _id: string;
  name: string;
  email?: string;
  phone?: string;
  message: string;
  status: "NEW" | "READ" | "REPLIED" | "ARCHIVED";
  adminNotes?: string;
  repliedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

type UnitStatus = "AVAILABLE" | "RESERVED" | "SOLD";
type ResidenceCompletionStatus =
  | "PLANNED"
  | "UNDER_CONSTRUCTION"
  | "DELIVERED";

interface ResidenceUnit {
  _id?: string;
  unitNumber: string;
  floor?: number;
  type?: string;
  typeCustom?: string;
  bedrooms?: number;
  bathrooms?: number;
  area: number;
  price?: number;
  status: UnitStatus;
  label?: string;
}

interface Residence {
  _id: string;
  referenceCode?: string;
  referenceGeneratedAt?: Date;

  title: string;
  slug: string;
  tagline?: string;
  description: string;
  developerName?: string;

  location: {
    city: string;
    district?: string;
    address?: string;
    coordinates?: {
      lat: number;
      lng: number;
    };
  };

  deliveryDate?: Date;
  completionStatus: ResidenceCompletionStatus;

  amenities?: string[];

  images?: Array<{
    url: string;
    isPublic: boolean;
  }>;
  coverImage?: string;
  documents?: Listing["documents"];

  units: ResidenceUnit[];
  totalUnits?: number;
  priceFrom?: number;

  agent?: {
    _id: string;
    firstname: string;
    lastname: string;
    email?: string;
    phone?: string;
  };

  isPublished: boolean;
  publishedAt?: Date;
  isFeatured: boolean;

  archived?: boolean;
  archivedAt?: Date;

  views: number;
  createdAt: Date;
  updatedAt: Date;
}
