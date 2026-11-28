/*
Before building the CRUD API, keep these points in mind:
1. Never allow public users to create or modify demo slots.
2. Only admins should manage slots.
3. Validate that the course exists and is published.
4. Validate that the instructor exists and is active.
5. Prevent overlapping sessions for the same instructor.
6. Do not allow capacity to be reduced below bookedCount.
7. Do not let users book cancelled or completed slots.
8. Do not allow bookedCount to be supplied or modified directly through the admin create/update request.
*/

// Admins
// Create demo slot
/*
Validate course and instructor.
Ensure the course is published.
Ensure the instructor is active.
Ensure start time is in the future.
Ensure end time is after start time.
Check instructor availability.
Set bookedCount = 0.
Set status = scheduled.
Set creationType = manual.
*/

import { Request, Response } from "express";
import { demoSlotSchema } from "../../utils/zod";
import Course, { CourseStatus } from "../../models/courses/course.model";
import Instructor, {
    InstructorStatus,
} from "../../models/instructor/instructor.model";
import DemoSlot, {
    BookingType,
    DemoSlotStatus,
    DemoSlotCreationType,
} from "../../models/bookings/demoSlot.model";

const DEFAULT_GROUP_CAPACITY = 5;

const createDemoSlot = async (req: Request, res: Response) => {
    // 1. Validate body (strict: rejects bookedCount, demoSlotStatus, creationType, etc.)
    const { data, error } = demoSlotSchema.safeParse(req.body);
    if (error) {
        return res.status(400).json({
            message: "Validation error",
            error: error.issues,
        });
    }
    const { courseId, instructorId, bookingType, startAt, endAt, capacity } =
        data;

    // 2. Time validation
    if (startAt <= new Date()) {
        return res
            .status(400)
            .json({ message: "Start time must be in the future" });
    }
    if (endAt <= startAt) {
        return res
            .status(400)
            .json({ message: "End time must be after start time" });
    }

    // 3. Course must exist and be published
    const course = await Course.findById(courseId);
    if (!course) {
        return res.status(404).json({ message: "Course not found" });
    }
    if (course.courseStatus !== CourseStatus.PUBLISHED) {
        return res.status(400).json({ message: "Course is not published" });
    }

    // 4. Instructor must exist and be active
    const instructor = await Instructor.findById(instructorId);
    if (!instructor) {
        return res.status(404).json({ message: "Instructor not found" });
    }
    if (instructor.instructorStatus !== InstructorStatus.ACTIVE) {
        return res.status(400).json({ message: "Instructor is not active" });
    }

    // 5. Instructor availability (cancelled slots don't block)
    const hasOverlap = await DemoSlot.exists({
        instructorId,
        demoSlotStatus: { $ne: DemoSlotStatus.CANCELLED },
        startAt: { $lt: endAt },
        endAt: { $gt: startAt },
    });

    if (hasOverlap) {
        return res.status(409).json({
            message: "Instructor is not available for the selected time slot",
        });
    }

    // 6. Capacity: always 1 for one-to-one, otherwise provided or default
    const finalCapacity =
        bookingType === BookingType.ONE_TO_ONE
            ? 1
            : (capacity ?? DEFAULT_GROUP_CAPACITY);

    // 7. Server-controlled fields are set here, never from the request
    const demoSlot = await DemoSlot.create({
        courseId,
        instructorId,
        bookingType,
        startAt,
        endAt,
        capacity: finalCapacity,
        bookedCount: 0,
        demoSlotStatus: DemoSlotStatus.SCHEDULED,
        creationType: DemoSlotCreationType.MANUAL,
    });

    return res.status(201).json({
        message: "Demo slot created successfully",
        data: demoSlot,
    });
};

// Get all demo slots
const getAllDemoSlots = async (req: Request, res: Response) => {
    const demoSlots = await DemoSlot.find();
    if (demoSlots.length === 0) {
        return res.status(404).json({
            message: "No demo slots found",
        });
    }
    return res.status(200).json({
        message: "Demo slots retrieved successfully",
        data: demoSlots,
    });
}

// Get slot details by ID
// Update demo slot
// Delete demo slot
// Activate/Cancel demo slot
// Update group slot capacity

// Public
// Get available demo slots for a course
// Get public slot details

export { createDemoSlot, getAllDemoSlots };
