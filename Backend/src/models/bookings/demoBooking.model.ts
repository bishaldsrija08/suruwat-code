import mongoose, { Document, Schema } from "mongoose";

export enum DemoBookingStatus {
    PENDING = "pending",
    CONFIRMED = "confirmed",
    REJECTED = "rejected",
    CANCELLED = "cancelled",
    COMPLETED = "completed",
    NO_SHOW = "no_show",
    RESCHEDULED = "rescheduled"
}

export interface IDemoBooking {
    demoSlotId: mongoose.Types.ObjectId;
    courseId: mongoose.Types.ObjectId;
    studentName: string;
    studentAge: number;
    parentName: string;
    parentEmail: string;
    parentPhone: string;
    message?: string;
    bookingStatus: DemoBookingStatus;
    bookingReference: string;
    adminNote?: string;
}

const demoBookingSchema = new Schema<IDemoBooking>({
    demoSlotId: {
        type: Schema.Types.ObjectId,
        ref: "DemoSlot",
        required: [true, "Demo Slot ID is required"]
    },
    courseId: {
        type: Schema.Types.ObjectId,
        ref: "Course",
        required: [true, "Course ID is required"]
    },
    studentName: {
        type: String,
        required: [true, "Student name is required"],
        trim: true
    },
    studentAge: {
        type: Number,
        required: [true, "Student age is required"],
        min: [1, "Age must be at least 1"],
        validate: {
            validator: Number.isInteger,
            message: "Age must be a whole number"
        }
    },
    parentName: {
        type: String,
        required: [true, "Parent name is required"],
        trim: true
    },
    parentEmail: {
        type: String,
        required: [true, "Parent email is required"],
        trim: true
    },
    parentPhone: {
        type: String,
        required: [true, "Parent phone is required"],
        trim: true
    },
    message: {
        type: String,
        trim: true
    },
    bookingStatus: {
        type: String,
        enum: DemoBookingStatus,
        default: DemoBookingStatus.PENDING,
        required: [true, "Booking status is required"]
    },
    bookingReference: {
        type: String,
        unique: true,
        required: [true, "Booking reference is required"]
    },
    adminNote: {
        type: String,
        trim: true
    }
}, {
    timestamps: true
});


const DemoBooking = mongoose.model<IDemoBooking>("DemoBooking", demoBookingSchema);

export default DemoBooking;