import { Schema, model, models } from "mongoose";

export type VisitStatus = "SCHEDULED" | "COMPLETED" | "CANCELLED" | "NO_SHOW";
export type VisitOutcome = "INTERESTED" | "NOT_INTERESTED" | "UNDECIDED";

export interface IVisit {
  listing?: Schema.Types.ObjectId;
  client: Schema.Types.ObjectId;
  /** The demand it answers; older records only know the client. */
  demand?: Schema.Types.ObjectId;
  agent: Schema.Types.ObjectId;

  // Free-text ref when visiting an external ("Autre") listing
  isExternalListing: boolean;
  externalListingRef?: string;
  /** A property of another agency (our client visits it): the partner agency and the property. */
  externalProperty?: { agency?: string; agencyPhone?: string; address?: string; propertyType?: string; price?: string; notes?: string };

  scheduledAt: Date;
  status: VisitStatus;

  outcome?: VisitOutcome;
  notes?: string;
  interestLevel?: number;
  clientFeedback?: string;
  refusalReason?: string;
  negotiable?: boolean;
  nextAction?: string;
  nextActionAt?: Date;
  calendarEventId?: Schema.Types.ObjectId;
  completedAt?: Date;
  cancelledAt?: Date;

  createdAt: Date;
  updatedAt: Date;
}

const visitSchema = new Schema<IVisit>(
  {
    listing: { type: Schema.Types.ObjectId, ref: "Listing" },
    client: { type: Schema.Types.ObjectId, ref: "Client", required: true },
    demand: { type: Schema.Types.ObjectId, ref: "Demand" },
    agent: { type: Schema.Types.ObjectId, ref: "User", required: true },

    isExternalListing: { type: Boolean, default: false },
    externalListingRef: { type: String, trim: true },
    externalProperty: {
      agency: { type: String, trim: true },
      agencyPhone: { type: String, trim: true },
      address: { type: String, trim: true },
      propertyType: { type: String, trim: true },
      price: { type: String, trim: true },
      notes: { type: String, trim: true },
    },

    scheduledAt: { type: Date, required: true },
    status: {
      type: String,
      enum: ["SCHEDULED", "COMPLETED", "CANCELLED", "NO_SHOW"],
      default: "SCHEDULED",
    },

    outcome: { type: String, enum: ["INTERESTED", "NOT_INTERESTED", "UNDECIDED"] },
    notes: { type: String },
    interestLevel: { type: Number, min: 1, max: 5 },
    clientFeedback: { type: String, trim: true },
    refusalReason: { type: String, trim: true },
    negotiable: { type: Boolean },
    nextAction: { type: String, trim: true },
    nextActionAt: { type: Date },
    calendarEventId: { type: Schema.Types.ObjectId, ref: "CalendarEvent" },
    completedAt: { type: Date },
    cancelledAt: { type: Date },
  },
  { timestamps: true }
);

visitSchema.index({ client: 1, scheduledAt: -1 });
visitSchema.index({ listing: 1, scheduledAt: -1 });
visitSchema.index({ agent: 1, scheduledAt: -1 });
visitSchema.index({ status: 1 });

const Visit = models.Visit || model<IVisit>("Visit", visitSchema);
export default Visit;
