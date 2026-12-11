import { z } from 'zod';
import { CategoryStatus } from '../models/courses/courseCategory.model';
import { CourseLevel, CourseMode, CourseStatus } from '../models/courses/course.model';
import { InstructorStatus } from '../models/instructor/instructor.model';
import { InquiryStatus, PreferredContact } from '../models/crm/courseInquiry.model';
import { IApplicationStatus } from '../models/applications/courseApplication.model';
import { BookingType } from '../models/bookings/demoSlot.model';
import { isRealDate, isValidTimezone } from '../models/bookings/demoSchedule.model';
import { DemoBookingStatus } from '../models/bookings/demoBooking.model';

const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, "Invalid ID");

export const courseCategorySchema = z.object({
    categoryName: z.string().min(1, "Course category name is required"),
    categoryDescription: z.string().optional(),
    categoryImage: z.string().optional(),
    categoryStatus: z.enum(CategoryStatus).optional(),
    categoryDisplayOrder: z.number().optional()
});

export const courseSchema = z.object({
    courseTitle: z.string().min(1, "Course title is required"),
    courseShortDescription: z.string().optional(),
    courseDescription: z.string().optional(),
    courseCategoryId: z.string().min(1, "Course category is required"),
    courseThumbnail: z.string().optional(),
    courseAgeGroupMin: z.number().optional(),
    courseAgeGroupMax: z.number().optional(),
    courseDuration: z.string().optional(),
    courseLevel: z.enum(CourseLevel).optional(),
    courseLearningOutcomes: z.array(z.string()).optional(),
    coursePrerequisites: z.array(z.string()).optional(),
    courseModules: z.array(z.string()).optional(),
    coursePrice: z.number().optional(),
    courseStatus: z.enum(CourseStatus).optional(),
    courseIsFeatured: z.boolean().optional(),
    courseDisplayOrder: z.number().optional(),
    courseInstructorId: objectId,
    courseMode: z.enum(CourseMode).optional()
})

export const instructorSchema = z.object({
    instructorName: z.string().min(1, "Instructor name is required"),
    instructorDesignation: z.string().min(1, "Instructor designation is required"),
    instructorProfileImage: z.string().optional(),
    instructorBio: z.string().optional(),
    instructorExpertise: z.array(z.string()).optional(),
    instructorExperience: z.number().optional(),
    instructorQualifications: z.array(z.string()).optional(),
    instructorSocialLinks: z.object({
        linkedin: z.string().optional(),
        github: z.string().optional(),
        portfolio: z.string().optional(),
        youtube: z.string().optional(),
    }).optional(),
    instructorStatus: z.enum(InstructorStatus).optional(),
    instructorDisplayOrder: z.number().optional()
})

export const courseInquirySchema = z.object({
    studentName: z.string().min(1, "Student name is required"),
    parentName: z.string().min(1, "Parent name is required"),
    parentEmail: z.string().email("Invalid email address"),
    parentPhone: z.string().min(1, "Parent phone is required"),
    courseId: objectId,
    studentAge: z.number().min(0, "Student age must be a positive number").max(18, "Student age must not exceed 18 years"),
    inquiryMessage: z.string().optional(),
    preferredContactMethod: z.enum(PreferredContact).optional(),
    inquiryStatus: z.enum(InquiryStatus).optional(),
    adminNotes: z.string().optional()
})

export const courseApplicationSchema = z.object({
    studentName: z.string().min(1, "Student name is required"),
    studentDateOfBirth: z.string().min(1, "Student date of birth is required"),
    studentAge: z.number().min(0, "Student age must be a positive number").max(18, "Student age must not exceed 18 years"),
    parentName: z.string().min(1, "Parent name is required"),
    parentEmail: z.string().email("Invalid email address"),
    parentPhone: z.string().min(1, "Parent phone is required"),
    courseId: objectId,
    previousExperience: z.string().optional(),
    preferredSchedule: z.string().optional(),
    message: z.string().optional(),
    applicationStatus: z.enum(IApplicationStatus).optional(),
    adminNotes: z.string().optional()
})

const demoSlotFields = z
    .object({
        courseId: objectId,
        instructorId: objectId,
        bookingType: z.enum(BookingType),
        startAt: z.coerce.date(),
        endAt: z.coerce.date(),
        capacity: z.number().int().min(1).optional(),
        timezone: z.string().refine(isValidTimezone, "Invalid timezone"),
    })
    .strict();

export const updateDemoSlotSchema = demoSlotFields.partial();

export const demoSlotSchema = demoSlotFields.superRefine((d, ctx) => {
    if (d.bookingType === BookingType.ONE_TO_ONE && d.capacity !== undefined && d.capacity !== 1) {
        ctx.addIssue({
            code: "custom",
            path: ["capacity"],
            message: "One-to-one slots always have capacity 1",
        });
    }
});

const demoScheduleBase = z.object({
    courseId: objectId,
    instructorId: objectId,
    bookingType: z.enum(BookingType),
    capacity: z.number().int().min(1, "Capacity must be at least 1"),
    durationMinutes: z.number().int().min(15, "Duration must be at least 15 minutes").max(480),
    daysOfWeek: z
        .array(z.number().int().min(0).max(6))
        .min(1, "At least one day of the week must be specified")
        .max(7)
        .refine((days) => new Set(days).size === days.length, "Days must be unique"),
    startTime: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/, "Start time must be in HH:mm format"),
    timezone: z.string().refine(isValidTimezone, "Invalid timezone"),
    startsOn: z.string().refine(isRealDate, "Invalid start date"),
    endsOn: z.string().refine(isRealDate, "Invalid end date"),
});

// CREATE
export const demoScheduleSchema = demoScheduleBase
    .extend({
        capacity: demoScheduleBase.shape.capacity.optional(),
        timezone: demoScheduleBase.shape.timezone.default("Asia/Kathmandu"),
        endsOn: demoScheduleBase.shape.endsOn.optional(),
    })
    .strict() // rejects scheduleStatus, generatedUntil, anything unknown
    .superRefine((d, ctx) => {
        if (d.bookingType === BookingType.ONE_TO_ONE && d.capacity !== undefined && d.capacity !== 1) {
            ctx.addIssue({ code: "custom", path: ["capacity"], message: "One-to-one schedules always have capacity 1" });
        }
        if (d.endsOn && d.endsOn < d.startsOn) {
            ctx.addIssue({ code: "custom", path: ["endsOn"], message: "End date cannot be before start date" });
        }
    });

// UPDATE (PATCH)
export const updateDemoScheduleSchema = demoScheduleBase
    .extend({ endsOn: demoScheduleBase.shape.endsOn.nullable() }) // null removes the end date
    .partial()
    .strict()
    .refine((d) => Object.keys(d).length > 0, { message: "No fields to update" });


// export interface IDemoBooking {
//     demoSlotId: mongoose.Types.ObjectId;
//     courseId: mongoose.Types.ObjectId;
//     studentName: string;
//     studentAge: number;
//     parentName: string;
//     parentEmail: string;
//     parentPhone: string;
//     message?: string;
//     bookingStatus: DemoBookingStatus;
//     bookingReference: string;
//     adminNote?: string;
// }

export const demoBookingBase = z.object({
    demoSlotId: objectId,
    courseId: objectId,
    students: z.array(z.object({
        studentName: z.string().trim().min(1, "Student name is required"),
        studentAge: z.number().int().min(4, "Student age must be at least 4").max(18, "Student age must not exceed 18"),
    }).strict()).min(1, "At least one student is required").max(8, "At most 8 students can be booked"),
    parentName: z.string().trim().min(1, "Parent name is required"),
    parentEmail: z.string().email("Invalid email address"),
    parentPhone: z.string().trim().min(1, "Parent phone is required"),
    message: z.string().optional(),
}).strict();

export const updateDemoBookingStatusSchema = z.object({
    bookingStatus: z.enum(DemoBookingStatus),
}).strict();


// CREATE
// UPDATE (PATCH)
// RESCHEDULE