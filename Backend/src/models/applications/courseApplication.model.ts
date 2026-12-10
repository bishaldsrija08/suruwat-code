import mongoose, { Document, Schema } from "mongoose";

export enum IApplicationStatus {
    PENDING = "pending",
    UNDER_REVIEW = "under_review",
    NEEDS_INFORMATION = "needs_information",
    APPROVED = "approved",
    REJECTED = "rejected",
    WITHDRAWN = "withdrawn",
}

export interface ICourseApplication extends Document {
    studentName: string;
    studentDateOfBirth: Date;
    studentAge: number;
    parentName: string;
    parentEmail: string;
    parentPhone: string;
    courseId: mongoose.Types.ObjectId;
    previousExperience?: string;
    preferredSchedule?: string;
    message?: string;
    applicationStatus: IApplicationStatus;
    adminNotes?: string;
}

const courseApplicationSchema = new Schema<ICourseApplication>({
    studentName: {
        type: String,
        required: [true, "Student name is required"],
        trim: true
    },
    studentDateOfBirth: {
        type: Date,
        required: [true, "Student date of birth is required"],
        trim: true
    },
    studentAge: {
        type: Number,
        required: [true, "Student age is required"],
        min: [0, "Student age must be a positive number"],
        max: [18, "Student age must not exceed 18 years"],
        trim: true
    },
    parentName: {
        type: String,
        required: [true, "Parent name is required"],
        trim: true
    },
    parentEmail: {
        type: String,
        required: [true, "Parent email is required"],
        trim: true,
        lowercase: true,
        unique: true
    },
    parentPhone: {
        type: String,
        required: [true, "Parent phone is required"],
        trim: true,
        unique: true
    },
    courseId: {
        type: mongoose.Types.ObjectId,
        ref: "Course",
        required: [true, "Course ID is required"]
    },
    previousExperience: {
        type: String,
        trim: true
    },
    //     preferredSchedule { days: [String],
    // timePreference: String }

    preferredSchedule: {
        type: {
            days: {
                type: [String],
                required: [true, "Days are required"]
            },
            timePreference: {
                type: String,
                required: [true, "Time preference is required"]
            }
        }
    },
    message: {
        type: String,
        trim: true
    },
    applicationStatus: {
        type: String,
        enum: IApplicationStatus,
        required: [true, "Application status is required"],
        default: IApplicationStatus.PENDING
    },
    adminNotes: {
        type: String,
        trim: true
    }
})

const CourseApplication = mongoose.model<ICourseApplication>("CourseApplication", courseApplicationSchema);

export default CourseApplication;