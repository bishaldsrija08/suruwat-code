import { Request, Response } from "express";
import { demoScheduleSchema, updateDemoScheduleSchema } from "../../utils/zod";
import { DateTime } from "luxon";
import Instructor, { InstructorStatus } from "../../models/instructor/instructor.model";
import Course, { CourseStatus } from "../../models/courses/course.model";
import DemoSchedule, {
    DEFAULT_GROUP_CAPACITY,
    IDemoSchedule,
    ScheduleStatus,
} from "../../models/bookings/demoSchedule.model";
import DemoSlot, {
    BookingType,
    DemoSlotCreationType,
    DemoSlotStatus,
} from "../../models/bookings/demoSlot.model";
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

// List all schedules
const listAllSchedules = async (req: Request, res: Response) => {
    const schedules = await DemoSchedule.find()
    // .populate("courseId instructorId");
    if (!schedules || schedules.length === 0) {
        return res.status(404).json({ message: "No schedules found" });
    }
    return res.status(200).json({
        message: "Schedules retrieved successfully",
        data: schedules,
    });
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
    if (schedule.scheduleStatus === ScheduleStatus.ENDED) {
        return res.status(409).json({ message: "Ended schedules cannot be updated" });
    }

    const { data, error } = updateDemoScheduleSchema.safeParse(req.body);
    if (error) {
        return res.status(400).json({ error: error.issues });
    }

    const courseId = data.courseId ?? schedule.courseId;
    const instructorId = data.instructorId ?? schedule.instructorId;
    const bookingType = data.bookingType ?? schedule.bookingType;
    const capacity = data.capacity ?? (
        bookingType !== schedule.bookingType && bookingType === BookingType.GROUP
            ? DEFAULT_GROUP_CAPACITY
            : schedule.capacity
    );
    const durationMinutes = data.durationMinutes ?? schedule.durationMinutes;
    const daysOfWeek = data.daysOfWeek ?? schedule.daysOfWeek;
    const startTime = data.startTime ?? schedule.startTime;
    const timezone = data.timezone ?? schedule.timezone;
    const startsOn = data.startsOn ?? schedule.startsOn;
    const endsOn = data.endsOn === undefined ? schedule.endsOn : (data.endsOn ?? undefined);

    // Validate the merged schedule because PATCH requests may only include some fields.
    if (endsOn && endsOn < startsOn) {
        return res.status(400).json({ message: "End date cannot be before start date" });
    }
    if (data.startsOn) {
        const today = DateTime.now().setZone(timezone).toISODate()!;
        if (startsOn < today) {
            return res.status(400).json({ message: "Start date cannot be in the past" });
        }
    }
    if (toMinutes(startTime) + durationMinutes > 24 * 60) {
        return res.status(400).json({ message: "A session must finish on the same day it starts" });
    }
    if (bookingType === BookingType.ONE_TO_ONE && data.capacity !== undefined && data.capacity !== 1) {
        return res.status(400).json({ message: "One-to-one schedules always have capacity 1" });
    }

    if (data.courseId && data.courseId.toString() !== schedule.courseId.toString()) {
        const course = await Course.findById(courseId);
        if (!course) {
            return res.status(404).json({ message: "Course not found" });
        }
        if (course.courseStatus !== CourseStatus.PUBLISHED) {
            return res.status(400).json({ message: "Course is not published" });
        }
    }
    if (data.instructorId && data.instructorId.toString() !== schedule.instructorId.toString()) {
        const instructor = await Instructor.findById(instructorId);
        if (!instructor) {
            return res.status(404).json({ message: "Instructor not found" });
        }
        if (instructor.instructorStatus !== InstructorStatus.ACTIVE) {
            return res.status(400).json({ message: "Instructor is not active" });
        }
    }

    // Prevent this update from creating a recurring time conflict with another schedule.
    const candidateSchedules = await DemoSchedule.find({
        _id: { $ne: schedule._id },
        instructorId,
        timezone,
        scheduleStatus: { $in: [ScheduleStatus.ACTIVE, ScheduleStatus.PAUSED] },
        daysOfWeek: { $in: daysOfWeek },
        startsOn: { $lte: endsOn || "9999-12-31" },
        $or: [
            { endsOn: { $gte: startsOn } },
            { endsOn: null },
        ],
    }).select("startTime durationMinutes");

    const startMinutes = toMinutes(startTime);
    const endMinutes = startMinutes + durationMinutes;
    const conflictingSchedule = candidateSchedules.find((candidate) => {
        const candidateStart = toMinutes(candidate.startTime);
        const candidateEnd = candidateStart + candidate.durationMinutes;
        return candidateStart < endMinutes && startMinutes < candidateEnd;
    });
    if (conflictingSchedule) {
        return res.status(409).json({
            message: "Instructor has a conflicting schedule",
            conflictingScheduleId: conflictingSchedule._id,
        });
    }

    // Keep one-to-one capacity fixed and let the schema hook sort the updated weekdays.
    schedule.set({
        courseId,
        instructorId,
        bookingType,
        capacity: bookingType === BookingType.ONE_TO_ONE ? 1 : capacity,
        durationMinutes,
        daysOfWeek,
        startTime,
        timezone,
        startsOn,
        endsOn,
    });
    await schedule.save();

    return res.status(200).json({
        message: "Schedule updated successfully",
        data: schedule,
    });
}

// Delete/disable schedule
const deleteSchedule = async (req: Request, res: Response) => {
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

    // If slots were already created, keep the schedule history and mark it ended
    // instead of deleting it and losing the link between the schedule and its slots.
    const hasGeneratedSlots = await DemoSlot.exists({
        recurringSchedule: schedule._id,
    });

    if (hasGeneratedSlots) {
        if (schedule.scheduleStatus !== ScheduleStatus.ENDED) {
            schedule.scheduleStatus = ScheduleStatus.ENDED;
            await schedule.save();
        }

        return res.status(200).json({
            message: "Schedule disabled because it has generated slots",
            data: schedule,
        });
    }

    const deletedSchedule = await DemoSchedule.findOneAndDelete({
        _id: schedule._id,
    });
    if (!deletedSchedule) {
        return res.status(409).json({ message: "Schedule changed. Please try again." });
    }

    return res.status(200).json({
        message: "Schedule deleted successfully",
    });
}

// Pause or activate
const pauseOrActivate = async (req: Request, res: Response) => {
    const { scheduleId } = req.params;
    if (!scheduleId) {
        return res.status(400).json({ message: "Schedule ID is required" });
    }
    if (!isValidObjectId(scheduleId)) {
        return res.status(400).json({ message: "Invalid Schedule ID" });
    }

    // Logic for pausing or activating the schedule
    const schedule = await DemoSchedule.findById(scheduleId);
    if (!schedule) {
        return res.status(404).json({ message: "Schedule not found" });
    }
    schedule.scheduleStatus = schedule.scheduleStatus === ScheduleStatus.ACTIVE ? ScheduleStatus.PAUSED : ScheduleStatus.ACTIVE;
    await schedule.save();
    return res.status(200).json({
        message: `Schedule ${schedule.scheduleStatus === ScheduleStatus.ACTIVE ? "activated" : "paused"} successfully`,
        data: schedule
    });
}

interface SlotGenerationResult {
    generatedCount: number;
    generatedSlots: unknown[];
    skipped: Array<{ date: string | null; reason: string }>;
    generatedThrough: string | null;
}

class ScheduleGenerationError extends Error {
    constructor(message: string, readonly statusCode: number) {
        super(message);
    }
}

const generateSlotsForSchedule = async (schedule: IDemoSchedule): Promise<SlotGenerationResult> => {
    const startMinutes = toMinutes(schedule.startTime);
    if (startMinutes + schedule.durationMinutes > 24 * 60) {
        throw new ScheduleGenerationError("A session must finish on the same day it starts", 400);
    }

    const [course, instructor] = await Promise.all([
        Course.findById(schedule.courseId),
        Instructor.findById(schedule.instructorId),
    ]);

    if (!course) {
        throw new ScheduleGenerationError("Course not found", 404);
    }
    if (course.courseStatus !== CourseStatus.PUBLISHED) {
        throw new ScheduleGenerationError("Course is not published", 409);
    }
    if (!instructor) {
        throw new ScheduleGenerationError("Instructor not found", 404);
    }
    if (instructor.instructorStatus !== InstructorStatus.ACTIVE) {
        throw new ScheduleGenerationError("Instructor is not active", 409);
    }

    const now = DateTime.now().setZone(schedule.timezone);
    if (!now.isValid) {
        throw new ScheduleGenerationError("Schedule timezone is invalid", 400);
    }

    const today = now.toISODate()!;
    const windowEnd = now.plus({ days: 29 }).toISODate()!; // 30-day window from today
    // Resume after the last processed date so re-runs don't re-list existing slots
    const dayAfterGenerated = schedule.generatedUntil
        ? DateTime.fromISO(schedule.generatedUntil, { zone: schedule.timezone }).plus({ days: 1 }).toISODate()!
        : today;
    let firstDate = schedule.startsOn > today ? schedule.startsOn : today;
    if (dayAfterGenerated > firstDate) {
        firstDate = dayAfterGenerated;
    }
    const lastDate = schedule.endsOn && schedule.endsOn < windowEnd
        ? schedule.endsOn
        : windowEnd;

    if (firstDate > lastDate) {
        return { generatedCount: 0, generatedSlots: [], skipped: [], generatedThrough: schedule.generatedUntil ?? null };
    }

    const occurrences: Array<{ date: string; startAt: Date; endAt: Date }> = [];
    const skipped: Array<{ date: string | null; reason: string }> = [];
    const generationTime = DateTime.now().toMillis();
    let date = DateTime.fromISO(firstDate, { zone: schedule.timezone }).startOf("day");
    const throughDate = DateTime.fromISO(lastDate, { zone: schedule.timezone }).startOf("day");

    while (date <= throughDate) {
        if (schedule.daysOfWeek.includes(date.weekday % 7)) {
            const [hour, minute] = schedule.startTime.split(":").map(Number);
            const start = date.set({ hour, minute, second: 0, millisecond: 0 });

            if (!start.isValid || start.hour !== hour || start.minute !== minute) {
                skipped.push({ date: date.toISODate()!, reason: "Scheduled local time does not exist" });
            } else if (start.toMillis() <= generationTime) {
                skipped.push({ date: date.toISODate()!, reason: "Scheduled time has already passed" });
            } else {
                occurrences.push({
                    date: date.toISODate()!,
                    startAt: start.toJSDate(),
                    endAt: start.plus({ minutes: schedule.durationMinutes }).toJSDate(),
                });
            }
        }
        date = date.plus({ days: 1 });
    }

    const existingSlots = occurrences.length
        ? await DemoSlot.find({
            recurringSchedule: schedule._id,
            startAt: { $in: occurrences.map((occurrence) => occurrence.startAt) },
        }).select("startAt")
        : [];
    const existingStartTimes = new Set(existingSlots.map((slot) => slot.startAt.getTime()));
    const newOccurrences = occurrences.filter((occurrence) => {
        if (existingStartTimes.has(occurrence.startAt.getTime())) {
            skipped.push({ date: occurrence.date, reason: "Slot already exists" });
            return false;
        }
        return true;
    });

    const conflictingSlots = newOccurrences.length
        ? await DemoSlot.find({
            instructorId: schedule.instructorId,
            demoSlotStatus: { $ne: DemoSlotStatus.CANCELLED },
            startAt: { $lt: new Date(Math.max(...newOccurrences.map((occurrence) => occurrence.endAt.getTime()))) },
            endAt: { $gt: new Date(Math.min(...newOccurrences.map((occurrence) => occurrence.startAt.getTime()))) },
        }).select("startAt endAt")
        : [];

    const slotsToCreate = newOccurrences.filter((occurrence) => {
        const conflict = conflictingSlots.some(
            (slot) => slot.startAt < occurrence.endAt && slot.endAt > occurrence.startAt,
        );
        if (conflict) {
            skipped.push({ date: occurrence.date, reason: "Instructor has a conflicting slot" });
        }
        return !conflict;
    });

    // Update paths skip model hooks, so don't trust the stored capacity for one-to-one
    const slotCapacity = schedule.bookingType === BookingType.ONE_TO_ONE
        ? 1
        : (schedule.capacity || DEFAULT_GROUP_CAPACITY);

    let createdSlots: unknown[] = [];
    let duplicateCount = 0;
    let missing = 0;
    if (slotsToCreate.length) {
        try {
            // Unordered so one duplicate doesn't stop the rest from being inserted
            createdSlots = await DemoSlot.insertMany(slotsToCreate.map((occurrence) => ({
                courseId: schedule.courseId,
                instructorId: schedule.instructorId,
                bookingType: schedule.bookingType,
                startAt: occurrence.startAt,
                endAt: occurrence.endAt,
                capacity: slotCapacity,
                bookedCount: 0,
                demoSlotStatus: DemoSlotStatus.SCHEDULED,
                creationType: DemoSlotCreationType.AUTOMATIC,
                recurringSchedule: schedule._id,
            })), { ordered: false });
        } catch (err) {
            // A concurrent request may have inserted the same slots; treat duplicate-key errors as skipped
            const bulkErr = err as {
                code?: number;
                insertedDocs?: unknown[];
                writeErrors?: Array<{ code?: number; err?: { code?: number }; errmsg?: string }>;
            };
            const writeErrors = bulkErr.writeErrors ?? [];
            const onlyDuplicates = writeErrors.length > 0
                ? writeErrors.every((e) => (e.code ?? e.err?.code) === 11000)
                : bulkErr.code === 11000;
            if (!onlyDuplicates) {
                throw err;
            }
            createdSlots = bulkErr.insertedDocs ?? [];
            duplicateCount = writeErrors.length;
            if (duplicateCount > 0) {
                skipped.push({ date: null, reason: `${duplicateCount} slot(s) already created by a concurrent request` });
            }
        }

        // Documents that failed model validation are dropped silently by unordered inserts
        missing = slotsToCreate.length - createdSlots.length - duplicateCount;
        if (missing > 0) {
            skipped.push({ date: null, reason: `${missing} slot(s) could not be created` });
        }
    }

    // Only advance when every slot is accounted for, so failed dates are retried next run.
    // Single-field update that never moves generatedUntil backwards.
    if (missing === 0) {
        await DemoSchedule.updateOne(
            {
                _id: schedule._id,
                $or: [
                    { generatedUntil: { $exists: false } },
                    { generatedUntil: null },
                    { generatedUntil: { $lt: lastDate } },
                ],
            },
            { $set: { generatedUntil: lastDate } },
        );
    }

    return {
        generatedCount: createdSlots.length,
        generatedSlots: createdSlots,
        skipped,
        generatedThrough: missing === 0 ? lastDate : (schedule.generatedUntil ?? null),
    };
};

// Generate slots manually for a specific schedule
const generateSlotsManually = async (req: Request, res: Response) => {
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
    if (schedule.scheduleStatus !== ScheduleStatus.ACTIVE) {
        return res.status(409).json({ message: "Only active schedules can generate slots" });
    }

    const data = await generateSlotsForSchedule(schedule);
    return res.status(200).json({
        message: "Demo slots generated successfully",
        data,
    });
}

// Generate slots for all active schedules
const generateSlotsForAllActiveSchedules = async (req: Request, res: Response) => {
    const schedules = await DemoSchedule.find({
        scheduleStatus: ScheduleStatus.ACTIVE,
    });

    const results: Array<{
        scheduleId: string;
        generatedCount: number;
        generatedThrough: string | null;
        skipped: Array<{ date: string | null; reason: string }>;
    }> = [];

    let totalGenerated = 0;

    for (const schedule of schedules) {
        const result = await generateSlotsForSchedule(schedule);
        totalGenerated += result.generatedCount;
        results.push({
            scheduleId: schedule._id.toString(),
            generatedCount: result.generatedCount,
            generatedThrough: result.generatedThrough,
            skipped: result.skipped,
        });
    }

    return res.status(200).json({
        message: "Demo slot generation completed",
        data: {
            scheduleCount: schedules.length,
            successCount: results.length,
            totalGenerated,
            results,
        },
    });
}



export default {
    createRecurringSchedule,
    listAllSchedules,
    getScheduleDetails,
    updateSchedule,
    deleteSchedule,
    pauseOrActivate,
    generateSlotsManually,
    generateSlotsForAllActiveSchedules
}