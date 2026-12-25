import { Schema, model, models } from "mongoose";

import {
  DEMAND_STATUS_VALUES,
  type DemandStatus,
  type DemandType,
} from "@/constants/demands";

export type { DemandStatus, DemandType };

export interface IDemand {
  client: Schema.Types.ObjectId;
  agent?: Schema.Types.ObjectId;
  createdBy: Schema.Types.ObjectId;
  type: DemandType;
  status: DemandStatus;

  budgetMin?: number;
  budgetMax?: number;
  priceCurrency?: "DZD" | "EUR" | "USD";
  wantedArea?: number;
  wantedAreaMin?: number;
  city?: string;
  wantedPropertyType?: string;
  wantedLayoutNotation?: "F" | "T";
  rooms?: number;
  /** With rooms: the client accepts rooms to roomsMax (F3 ou F4 = 3 to 4). Without it, rooms is exact. */
  roomsMax?: number;
  furnished?: boolean;
  floorMin?: number;
  floorMax?: number;
  preferredLocation?: string;
  notes?: string;

  closedAt?: Date;
  closeReason?: string;
  /** Set by the migration: the client this demand was copied from. */
  migratedFromClient?: boolean;

  createdAt: Date;
  updatedAt: Date;
}

const demandSchema = new Schema<IDemand>(
  {
    client: { type: Schema.Types.ObjectId, ref: "Client", required: true, index: true },
    agent: { type: Schema.Types.ObjectId, ref: "User", index: true },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    type: { type: String, enum: ["BUYER", "RENTER", "INVESTOR"], required: true },
    status: { type: String, enum: DEMAND_STATUS_VALUES, default: "COLD", index: true },

    budgetMin: Number,
    budgetMax: Number,
    priceCurrency: { type: String, enum: ["DZD", "EUR", "USD"], default: "DZD" },
    wantedArea: Number,
    wantedAreaMin: Number,
    city: String,
    wantedPropertyType: String,
    wantedLayoutNotation: { type: String, enum: ["F", "T"] },
    rooms: Number,
    roomsMax: Number,
    furnished: Boolean,
    floorMin: Number,
    floorMax: Number,
    preferredLocation: String,
    notes: String,

    closedAt: Date,
    closeReason: String,
    migratedFromClient: Boolean,
  },
  { timestamps: true }
);

demandSchema.index({ client: 1, status: 1 });

const Demand = models.Demand || model<IDemand>("Demand", demandSchema);

export default Demand;
