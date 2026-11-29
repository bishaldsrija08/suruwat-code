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
import { demoSlotSchema, updateDemoSlotSchema } from "../../utils/zod";
import Course, { CourseStatus } from "../../models/courses/course.model";
import Instructor, {
    InstructorStatus,
} from "../../models/instructor/instructor.model";
import DemoSlot, {
    BookingType,
    DemoSlotStatus,
    DemoSlotCreationType,
} from "../../models/bookings/demoSlot.model";
import { isValidObjectId } from "mongoose";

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
const getDemoSlotById = async (req: Request, res: Response) => {
    const { slotId } = req.params;
    if (!slotId) {
        return res.status(400).json({ message: "Slot ID is required" });
    }

    if (!isValidObjectId(slotId)) {
        return res.status(400).json({ message: "Invalid slot ID" });
    }

    const demoSlot = await DemoSlot.findById(slotId);
    if (!demoSlot) {
        return res.status(404).json({ message: "Demo slot not found" });
    }

    return res.status(200).json({
        message: "Demo slot retrieved successfully",
        data: demoSlot,
    });
}

// Update demo slot
const updateDemoSlot = async (req: Request, res: Response) => {
    const { slotId } = req.params;
    if (!slotId) {
        return res.status(400).json({ message: "Slot ID is required" });
    }
    if (!isValidObjectId(slotId)) {
        return res.status(400).json({ message: "Invalid slot ID" });
    }

    const demoSlot = await DemoSlot.findById(slotId);
    if (!demoSlot) {
        return res.status(404).json({ message: "Demo slot not found" });
    }

    if (demoSlot.demoSlotStatus !== DemoSlotStatus.SCHEDULED) {
        return res.status(400).json({ message: "Only scheduled slots can be updated" });
    }

    const now = new Date();
    if (demoSlot.startAt <= now) {
        return res.status(400).json({ message: "Cannot update a slot that has already started" });
    }

    const { data, error } = updateDemoSlotSchema.safeParse(req.body);
    if (error) {
        return res.status(400).json({
            message: "Validation error",
            error: error.issues,
        });
    }

    // Merge: final value = new value if sent, otherwise existing value
    const courseId = data.courseId ?? demoSlot.courseId;
    const instructorId = data.instructorId ?? demoSlot.instructorId;
    const bookingType = data.bookingType ?? demoSlot.bookingType;
    const startAt = data.startAt ?? demoSlot.startAt;
    const endAt = data.endAt ?? demoSlot.endAt;

    // Work out what actually changed
    const courseIdChanged = courseId.toString().toLowerCase() !== demoSlot.courseId.toString();
    const instructorIdChanged = instructorId.toString().toLowerCase() !== demoSlot.instructorId.toString();
    const bookingTypeChanged = bookingType !== demoSlot.bookingType;
    const startAtChanged = startAt.getTime() !== demoSlot.startAt.getTime();
    const endAtChanged = endAt.getTime() !== demoSlot.endAt.getTime();
    const timeChanged = startAtChanged || endAtChanged; // gives true if either start or end time changed

    const lockedFieldsChanged = courseIdChanged || instructorIdChanged || bookingTypeChanged || timeChanged; // gives true if any of the locked fields changed

    // Slots with bookings: only capacity may change
    if (lockedFieldsChanged && demoSlot.bookedCount > 0) {
        return res.status(400).json({ message: "Cannot update a slot with existing bookings. Cancel the slot and create a new one." });
    }

    // Time validation
    if (startAtChanged && startAt <= now) {
        return res.status(400).json({ message: "Start time must be in the future" });
    }
    if (endAt <= startAt) {
        return res.status(400).json({ message: "End time must be after start time" });
    }

    // Capacity rules
    let finalCapacity: number;
    if (bookingType === BookingType.ONE_TO_ONE) {
        if (data.capacity !== undefined && data.capacity !== 1) {
            return res.status(400).json({ message: "One-to-one slots always have capacity 1" });
        }
        finalCapacity = 1;
    } else {
        finalCapacity = data.capacity ?? (bookingTypeChanged ? DEFAULT_GROUP_CAPACITY : demoSlot.capacity);
    }
    if (finalCapacity < demoSlot.bookedCount) {
        return res.status(409).json({
            message: `Capacity cannot be less than the booked count (${demoSlot.bookedCount})`,
        });
    }

    // Re-validate course and instructor only if changed
    if (courseIdChanged) {
        const course = await Course.findById(courseId);
        if (!course) {
            return res.status(404).json({ message: "Course not found" });
        }
        if (course.courseStatus !== CourseStatus.PUBLISHED) {
            return res.status(400).json({ message: "Course is not published" });
        }
    }
    if (instructorIdChanged) {
        const instructor = await Instructor.findById(instructorId);
        if (!instructor) {
            return res.status(404).json({ message: "Instructor not found" });
        }
        if (instructor.instructorStatus !== InstructorStatus.ACTIVE) {
            return res.status(400).json({ message: "Instructor is not active" });
        }
    }

    // Overlap check (exclude this slot, ignore cancelled ones)
    if (instructorIdChanged || timeChanged) {
        const hasOverlap = await DemoSlot.exists({
            _id: { $ne: demoSlot._id },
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
    }
    // 11. Atomic update. The filter protects against a booking landing between our read and this write.
    const filter: Record<string, unknown> = {
        _id: demoSlot._id,
        demoSlotStatus: DemoSlotStatus.SCHEDULED,
        courseId: demoSlot.courseId,
        instructorId: demoSlot.instructorId,
        bookingType: demoSlot.bookingType,
        startAt: { $eq: demoSlot.startAt, $gt: new Date() },
        endAt: demoSlot.endAt,
        capacity: demoSlot.capacity,
        // if locked fields change, there must still be zero bookings;
        // otherwise capacity must not drop below the current bookedCount
        bookedCount: lockedFieldsChanged ? 0 : { $lte: finalCapacity },
    };

    const updatedSlot = await DemoSlot.findOneAndUpdate(
        filter,
        {
            $set: {
                courseId,
                instructorId,
                bookingType,
                startAt,
                endAt,
                capacity: finalCapacity,
            },
        },
        { new: true, runValidators: true }
    );
    if (!updatedSlot) {
        return res.status(409).json({ message: "Demo slot changed. Please try again." });
    }
    return res.status(200).json({
        message: "Demo slot updated successfully",
        data: updatedSlot,
    });

}
// Delete demo slot
const deleteDemoSlot = async (req: Request, res: Response) => {
    const { slotId } = req.params;
    if (!slotId) {
        return res.status(400).json({ message: "Slot ID is required" });
    }

    if (!isValidObjectId(slotId)) {
        return res.status(400).json({ message: "Invalid slot ID" });
    }

    const demoSlot = await DemoSlot.findById(slotId);
    if (!demoSlot) {
        return res.status(404).json({ message: "Demo slot not found" });
    }

    // Only allow deletion of slots that are not booked
    if (demoSlot.bookedCount > 0) {
        return res.status(400).json({ message: "Cannot delete a slot that has bookings" });
    }

    if (demoSlot.demoSlotStatus !== DemoSlotStatus.SCHEDULED) {
        return res.status(400).json({ message: "Only scheduled slots can be deleted" });
    }

    const deletedSlot = await DemoSlot.findOneAndDelete({
        _id: demoSlot._id,
        demoSlotStatus: DemoSlotStatus.SCHEDULED,
        bookedCount: 0,
    });
    if (!deletedSlot) {
        return res.status(409).json({ message: "Demo slot changed. Please try again." });
    }
    return res.status(200).json({
        message: "Demo slot deleted successfully",
    });
}

// Completed/Cancel demo slot
const changeDemoSlotStatus = async (req: Request, res: Response) => {
    const { slotId } = req.params;
    const { newStatus } = req.body ?? {};
    if (!slotId) {
        return res.status(400).json({ message: "Slot ID is required" });
    }

    if (!isValidObjectId(slotId)) {
        return res.status(400).json({ message: "Invalid slot ID" });
    }

    if (!newStatus || !Object.values(DemoSlotStatus).includes(newStatus)) {
        return res.status(400).json({ message: "Invalid or missing newStatus" });
    }

    const demoSlot = await DemoSlot.findById(slotId);
    if (!demoSlot) {
        return res.status(404).json({ message: "Demo slot not found" });
    }

    if (newStatus === DemoSlotStatus.SCHEDULED && demoSlot.demoSlotStatus !== DemoSlotStatus.SCHEDULED) {
        const hasOverlap = await DemoSlot.exists({
            _id: { $ne: demoSlot._id },
            instructorId: demoSlot.instructorId,
            demoSlotStatus: { $ne: DemoSlotStatus.CANCELLED },
            startAt: { $lt: demoSlot.endAt },
            endAt: { $gt: demoSlot.startAt },
        });
        if (hasOverlap) {
            return res.status(409).json({ message: "Instructor is not available for the selected time slot" });
        }
    }

    const updatedSlot = await DemoSlot.findOneAndUpdate(
        {
            _id: demoSlot._id,
            demoSlotStatus: demoSlot.demoSlotStatus,
            instructorId: demoSlot.instructorId,
            startAt: demoSlot.startAt,
            endAt: demoSlot.endAt,
        },
        { demoSlotStatus: newStatus },
        { new: true, runValidators: true }
    );
    if (!updatedSlot) {
        return res.status(409).json({ message: "Demo slot changed. Please try again." });
    }
    return res.status(200).json({
        message: `Demo slot status changed to ${newStatus} successfully`,
    });
}

// Update group slot capacity
const updateGroupSlotCapacity = async (req: Request, res: Response) => {
    const { slotId } = req.params;
    const { newCapacity } = req.body ?? {};

    if (!slotId) {
        return res.status(400).json({ message: "Slot ID is required" });
    }

    if (!isValidObjectId(slotId)) {
        return res.status(400).json({ message: "Invalid slot ID" });
    }

    if (typeof newCapacity !== "number" || !Number.isInteger(newCapacity) || newCapacity < 1) {
        return res.status(400).json({ message: "Invalid or missing new capacity" });
    }

    const demoSlot = await DemoSlot.findById(slotId);
    if (!demoSlot) {
        return res.status(404).json({ message: "Demo slot not found" });
    }

    if (demoSlot.bookingType !== BookingType.GROUP) {
        return res.status(400).json({ message: "Only group slots can have their capacity updated" });
    }

    if (demoSlot.demoSlotStatus !== DemoSlotStatus.SCHEDULED || demoSlot.startAt <= new Date()) {
        return res.status(400).json({ message: "Only upcoming scheduled slots can be updated" });
    }
    if (newCapacity < demoSlot.bookedCount) {
        return res.status(409).json({
            message: `Capacity cannot be less than the booked count (${demoSlot.bookedCount})`,
        });
    }

    const updatedSlot = await DemoSlot.findOneAndUpdate(
        {
            _id: demoSlot._id,
            bookingType: BookingType.GROUP,
            demoSlotStatus: DemoSlotStatus.SCHEDULED,
            startAt: { $gt: new Date() },
            bookedCount: { $lte: newCapacity },
        },
        { capacity: newCapacity },
        { new: true, runValidators: true }
    );
    if (!updatedSlot) {
        return res.status(409).json({ message: "Demo slot changed. Please try again." });
    }
    return res.status(200).json({
        message: `Demo slot capacity updated to ${newCapacity} successfully`,
    });
}

// Public
// Get available demo slots for a course
const getAvailableDemoSlotsForCourse = async (req: Request, res: Response) => {
    const { courseId } = req.params;

    if (!courseId) {
        return res.status(400).json({ message: "Course ID is required" });
    }

    if (!isValidObjectId(courseId)) {
        return res.status(400).json({ message: "Invalid course ID" });
    }

    const demoSlots = await DemoSlot.find({
        courseId: courseId,
        demoSlotStatus: DemoSlotStatus.SCHEDULED,
        startAt: { $gt: new Date() },
        $expr: { $lt: ["$bookedCount", "$capacity"] } // Only slots that are not fully booked
    });

    if (demoSlots.length === 0) {
        return res.status(404).json({
            message: "No available demo slots found for this course",
        });
    }

    return res.status(200).json({
        message: "Available demo slots retrieved successfully",
        data: demoSlots
    });
}
// Get public slot details to check availability before booking
// Only scheduled slots that are not fully booked can be retrieved
const getPublicSlotDetails = async (req: Request, res: Response) => {
    const { slotId } = req.params;
    if (!slotId) {
        return res.status(400).json({ message: "Slot ID is required" });
    }
    if (!isValidObjectId(slotId)) {
        return res.status(400).json({ message: "Invalid slot ID" });
    }
    const demoSlot = await DemoSlot.findById(slotId);
    if (!demoSlot) {
        return res.status(404).json({ message: "Demo slot not found" });
    }
    if (demoSlot.demoSlotStatus !== DemoSlotStatus.SCHEDULED || demoSlot.startAt <= new Date()) {
        return res.status(400).json({ message: "Demo slot is not available for booking" });
    }
    if (demoSlot.bookedCount >= demoSlot.capacity) {
        return res.status(400).json({ message: "Demo slot is fully booked" });
    }
    return res.status(200).json({
        message: "Demo slot details retrieved successfully",
        data: demoSlot
    });
}

export { createDemoSlot, getAllDemoSlots, getDemoSlotById, updateDemoSlot, deleteDemoSlot, changeDemoSlotStatus, updateGroupSlotCapacity, getAvailableDemoSlotsForCourse, getPublicSlotDetails };
