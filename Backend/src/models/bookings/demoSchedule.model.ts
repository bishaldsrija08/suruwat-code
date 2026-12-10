import mongoose, { Document, Schema } from "mongoose";
import { BookingType } from "./demoSlot.model";
import { DateTime } from "luxon";

export enum ScheduleStatus {
    ACTIVE = "active",
    PAUSED = "paused",
    ENDED = "ended"
}

// single source of truth for the default group capacity (matches DemoSlot)
export const DEFAULT_GROUP_CAPACITY = 5;

export interface IDemoSchedule extends Document {
    courseId: mongoose.Types.ObjectId;
    instructorId: mongoose.Types.ObjectId;
    bookingType: BookingType;
    capacity: number;
    durationMinutes: number;
    daysOfWeek: number[];   // Sunday = 0 ... Saturday = 6
    startTime: string;      // local clock time in `timezone`, "HH:mm"
    timezone: string;       // IANA name, e.g. "Asia/Kathmandu"
    startsOn: string;       // calendar date "YYYY-MM-DD" in `timezone`
    endsOn?: string;
    scheduleStatus: ScheduleStatus;
    generatedUntil?: string; // last calendar date processed by the generator
}

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

// "2026-02-31" matches the regex but is not a real date; this catches it
export const isRealDate = (value: string): boolean => {
    if (!DATE_REGEX.test(value)) return false;
    const [y, m, d] = value.split("-").map(Number);
    const date = new Date(Date.UTC(y, m - 1, d));
    return (
        date.getUTCFullYear() === y &&
        date.getUTCMonth() === m - 1 &&
        date.getUTCDate() === d
    );
};

// Validates a timezone string using Luxon
export const isValidTimezone = (tz: string): boolean => {
    try {
        DateTime.now().setZone(tz);
        return true;
    } catch {
        return false;
    }
};

const demoScheduleSchema = new Schema<IDemoSchedule>({
    courseId: {
        type: Schema.Types.ObjectId,
        ref: "Course",
        required: [true, "Course ID is required"]
    },
    instructorId: {
        type: Schema.Types.ObjectId,
        ref: "Instructor",
        required: [true, "Instructor ID is required"]
    },
    bookingType: {
        type: String,
        enum: BookingType,
        required: [true, "Booking type is required"]
    },
    capacity: {
        type: Number,
        default: DEFAULT_GROUP_CAPACITY,
        required: [true, "Capacity is required"],
        min: [1, "Capacity must be at least 1"]
    },
    durationMinutes: {
        type: Number,
        required: [true, "Duration is required"],
        min: [15, "Duration must be at least 15 minutes"],
        validate: {
            validator: Number.isInteger,
            message: "Duration must be a whole number of minutes"
        }
    },
    daysOfWeek: {
        type: [Number],
        required: [true, "Days of week are required"],
        validate: {
            validator: (days: number[]) =>
                days.length > 0 &&
                days.every((d) => Number.isInteger(d) && d >= 0 && d <= 6) &&
                new Set(days).size === days.length,
            message: "Select valid, unique days of the week (0 = Sunday ... 6 = Saturday)"
        }
    },
    startTime: {
        type: String,
        required: [true, "Start time is required"],
        match: [/^([01]\d|2[0-3]):([0-5]\d)$/, "Start time must be in HH:mm format"]
    },
    timezone: {
        type: String,
        default: "Asia/Kathmandu",
        required: [true, "Timezone is required"],
        validate: {
            validator: isValidTimezone,
            message: "Invalid timezone"
        }
    },
    startsOn: {
        type: String,
        required: [true, "Start date is required"],
        validate: {
            validator: isRealDate,
            message: "Start date must be a valid date in YYYY-MM-DD format"
        }
    },
    endsOn: {
        type: String,
        validate: {
            validator: (value: string) => value == null || isRealDate(value),
            message: "End date must be a valid date in YYYY-MM-DD format"
        }
    },
    scheduleStatus: {
        type: String,
        enum: ScheduleStatus,
        default: ScheduleStatus.ACTIVE
    },
    generatedUntil: {
        type: String,
        validate: {
            validator: (value: string) => value == null || isRealDate(value),
            message: "Generated until must be a valid date in YYYY-MM-DD format"
        }
    }
}, { timestamps: true });

// indexes
demoScheduleSchema.index({ courseId: 1, scheduleStatus: 1 });
demoScheduleSchema.index({ instructorId: 1, scheduleStatus: 1 });
demoScheduleSchema.index({ scheduleStatus: 1, generatedUntil: 1 });

// Runs on save()/create() only, not on findOneAndUpdate; the update service must repeat these rules
demoScheduleSchema.pre<IDemoSchedule>("validate", function () {
    if (this.bookingType === BookingType.ONE_TO_ONE) {
        this.capacity = 1;
    }
    if (this.daysOfWeek) {
        this.daysOfWeek = [...this.daysOfWeek].sort((a, b) => a - b);
    }
    if (this.endsOn && this.startsOn && this.endsOn < this.startsOn) {
        this.invalidate("endsOn", "End date cannot be before start date");
    }
});

const DemoSchedule = mongoose.model<IDemoSchedule>("DemoSchedule", demoScheduleSchema);

export default DemoSchedule;

// Stores recurring weekly templates ("every Sunday and Tuesday at 10:00").
// A generator service later turns each template into real DemoSlot documents.