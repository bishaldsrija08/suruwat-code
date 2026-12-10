import mongoose, { Document, Schema } from "mongoose";
import { isValidTimezone } from "./demoSchedule.model";

export enum BookingType {
    ONE_TO_ONE = "one_to_one",
    GROUP = "group"
}

export enum DemoSlotStatus {
    SCHEDULED = "scheduled",
    COMPLETED = "completed",
    CANCELLED = "cancelled"
}

export enum DemoSlotCreationType {
    MANUAL = "manual",
    AUTOMATIC = "automatic"
}

export interface IDemoSlot extends Document {
    courseId: mongoose.Types.ObjectId;
    instructorId: mongoose.Types.ObjectId;
    bookingType: BookingType;
    startAt: Date;
    endAt: Date;
    capacity: number;
    bookedCount: number;
    demoSlotStatus: DemoSlotStatus;
    creationType: DemoSlotCreationType;
    recurringSchedule?: mongoose.Types.ObjectId;
    timezone: string;
}

const demoSlotSchema = new Schema<IDemoSlot>({
    courseId: {
        type: mongoose.Types.ObjectId,
        ref: "Course",
        required: [true, "Course ID is required"]
    },
    instructorId: {
        type: mongoose.Types.ObjectId,
        ref: "Instructor",
        required: [true, "Instructor ID is required"]
    },
    bookingType: {
        type: String,
        enum: BookingType,
        required: [true, "Booking type is required"]
    },
    startAt: {
        type: Date,
        required: [true, "Start time is required"]
    },
    endAt: {
        type: Date,
        required: [true, "End time is required"],
        validate: {
            validator: function (this: unknown, value: Date): boolean {
                const startAt = this instanceof mongoose.Query
                    ? this.get("startAt")
                    : typeof this === "object" && this !== null && "startAt" in this
                        ? this.startAt
                        : undefined;
                return (
                    startAt instanceof Date &&
                    value > startAt
                );
            },
            message: "End time must be after start time"
        }
    },
    capacity: {
        type: Number,
        default: 5,
        required: [true, "Capacity is required"],
        min: [1, "Capacity must be at least 1"]
    },
    bookedCount: {
        type: Number,
        default: 0,
        min: [0, "Booked count cannot be negative"]
    },
    demoSlotStatus: {
        type: String,
        enum: DemoSlotStatus,
        default: DemoSlotStatus.SCHEDULED
    },
    creationType: {
        type: String,
        enum: DemoSlotCreationType,
        default: DemoSlotCreationType.MANUAL
    },
    recurringSchedule: {
        type: Schema.Types.ObjectId,
        ref: "DemoSchedule"
    },
    timezone: {
        type: String,
        required: [true, "Timezone is required"],
        validate: {
            validator: isValidTimezone,
            message: "Invalid timezone"
        },
        default: "Asia/Kathmandu"
    }
}, {
    timestamps: true
})

// Index to ensure no duplicate slots for the same recurring schedule at the same time
demoSlotSchema.index(
    {
        recurringSchedule: 1,
        startAt: 1,
    },
    {
        unique: true,
        partialFilterExpression: {
            recurringSchedule: { $type: "objectId" },
        },
    }
);

// set capacity based on booking type
demoSlotSchema.pre<IDemoSlot>("validate", function () {
    if (this.bookingType === BookingType.ONE_TO_ONE) {
        this.capacity = 1;
    }
    if (this.bookingType === BookingType.GROUP && this.capacity == null) {
        this.capacity = 5;
    }
    if (this.capacity < this.bookedCount) {
        this.invalidate("capacity", "Capacity cannot be less than booked count");
    }
    if (this.creationType === DemoSlotCreationType.AUTOMATIC && !this.recurringSchedule) {
        this.invalidate("recurringSchedule", "Automatic creation type is not allowed");
    }
})

const DemoSlot = mongoose.model<IDemoSlot>("DemoSlot", demoSlotSchema);

export default DemoSlot;


// Manages demo class slots for instructors and courses, supporting one-to-one and group bookings.
// Tracks demo timing, capacity, booked students, booking status, and manual or automatic slot creation.
// Enforces validation rules for booking capacity, valid time ranges, and recurring schedules.