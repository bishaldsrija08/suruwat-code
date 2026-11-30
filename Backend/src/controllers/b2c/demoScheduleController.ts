import { Request, Response } from "express";
import { demoScheduleSchema } from "../../utils/zod";
import { DateTime } from "luxon";
import Instructor, { InstructorStatus } from "../../models/instructor/instructor.model";
import Course, { CourseStatus } from "../../models/courses/course.model";
import DemoSchedule, { DEFAULT_GROUP_CAPACITY, ScheduleStatus } from "../../models/bookings/demoSchedule.model";
import { BookingType } from "../../models/bookings/demoSlot.model";
import { isValidObjectId } from "mongoose";

// Helper function to convert "HH:mm" to minutes
const toMinutes = (hhmm: string): number => {
    const [h, m] = hhmm.split(":").map(Number);
    return h * 60 + m;
};

// Create recurring schedule
const createRecurringSchedule = async (req: Request, res: Response) => {
    const { error, data } = demoScheduleSchema.safeParse(req.body);
    if (error) {
        return res.status(400).json({ error: error.issues });
    }
    const {
        courseId, instructorId, bookingType, capacity, durationMinutes, daysOfWeek, startTime, timezone, startsOn, endsOn, } = data;
    // Validate that startsOn is not in the past
    const today = DateTime.now().setZone(timezone).toISODate()!;
    if (startsOn < today) {
        return res.status(400).json({ error: "Start date cannot be in the past" });
    }

    // A session must finish on the same day it starts
    const startMinutes = toMinutes(startTime);
    const endMinutes = startMinutes + durationMinutes;
    if (endMinutes > 24 * 60) {
        return res.status(400).json({ error: "A session must finish on the same day it starts" });
    }

    // Course must exist and be published
    const course = await Course.findById(courseId);
    if (!course) {
        return res.status(404).json({ message: "Course not found" });
    }
    if (course.courseStatus !== CourseStatus.PUBLISHED) {
        return res.status(400).json({ message: "Course is not published" });
    }

    // 5. Instructor must exist and be active
    const instructor = await Instructor.findById(instructorId);
    if (!instructor) {
        return res.status(404).json({ message: "Instructor not found" });
    }
    if (instructor.instructorStatus !== InstructorStatus.ACTIVE) {
        return res.status(400).json({ message: "Instructor is not active" });
    }

    // Instructor's other schedules must not clash with this pattern. Same timezone only; the generator also reports conflicts per slot.
    const candidateSchedule = await DemoSchedule.find({
        instructorId,
        timezone,
        scheduleStatus: { $in: [ScheduleStatus.ACTIVE, ScheduleStatus.PAUSED] },
        daysOfWeek: { $in: daysOfWeek },
        startsOn: { $lte: endsOn || "9999-12-31" },
        $or: [
            { endsOn: { $gte: startsOn } },
            { endsOn: null },
        ],
    }).select("startTime durationMinutes daysOfWeek");

    const clash = candidateSchedule.find((s) => {
        const sStart = toMinutes(s.startTime);
        const sEnd = sStart + s.durationMinutes;
        return sStart < endMinutes && startMinutes < sEnd;
    });
    if (clash) {
        return res.status(409).json({ message: "Instructor has a conflicting schedule", conflictingScheduleId: clash._id });
    }

    // Capacity: always 1 for one-to-one, otherwise provided or default
    const finalCapacity = bookingType === BookingType.ONE_TO_ONE ? 1 : (capacity || DEFAULT_GROUP_CAPACITY);

    // Create with server-controlled fields set here
    const schedule = await DemoSchedule.create({
        courseId,
        instructorId,
        bookingType,
        capacity: finalCapacity,
        durationMinutes,
        daysOfWeek,
        startTime,
        timezone,
        startsOn,
        ...(endsOn && { endsOn }),
        scheduleStatus: ScheduleStatus.ACTIVE,
    });

    return res.status(201).json({
        message: "Recurring schedule created successfully",
        data: schedule,
    });
};

export { createRecurringSchedule };

// List schedules
const listSchedules = async (req: Request, res: Response) => {

}
// Get schedule details
const getScheduleDetails = async (req: Request, res: Response) => {
    const { scheduleId } = req.params;
    if (!scheduleId) {
        return res.status(400).json({ message: "Schedule ID is required" });
    }
    if (!isValidObjectId(scheduleId)) {
        return res.status(400).json({ message: "Invalid Schedule ID" });
    }
    const schedule = await DemoSchedule.findById(scheduleId);
    if (!schedule) {
        return res.status(404).json({ message: "Schedule not found" });
    }
    return res.status(200).json({
        message: "Schedule details retrieved successfully",
        data: schedule
    })
}
// Update schedule
const updateSchedule = async (req: Request, res: Response) => {

}
// Delete/disable schedule
const deleteSchedule = async (req: Request, res: Response) => {
    const { scheduleId } = req.params;
    if (!scheduleId) {
        return res.status(400).json({ message: "Schedule ID is required" });
    }
    if(!isValidObjectId(scheduleId)) {
        return res.status(400).json({ message: "Invalid Schedule ID" });
    }
    // if there are any slots generated for this schedule, we cannot delete it. We can only disable it.
    

}
// Pause or activate
// Generate slots manually
// Generate slots for all active schedules



export default {
    createRecurringSchedule,
    // listSchedules
    getScheduleDetails,
    // updateSchedule
    deleteSchedule
    // pauseOrActivate
    // generateSlotsManually
    // generateSlotsForAllActiveSchedules
}