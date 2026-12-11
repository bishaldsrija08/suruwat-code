// Capacity management
// - Two children mean two reserved seats.
// - Group capacity defaults to 5.
// - One-to-one capacity remains 1, so a parent cannot book two children into a one-to-one slot.
// - Pending, confirmed and rescheduled bookings occupy seats.
// - Rejected and cancelled bookings release seats.

import { Request, Response } from "express";
import mongoose, { isValidObjectId } from "mongoose";
import { randomUUID } from "crypto";
import DemoBooking, { DemoBookingStatus } from "../../models/bookings/demoBooking.model";
import DemoSlot, { DemoSlotStatus } from "../../models/bookings/demoSlot.model";
import { demoBookingBase, updateDemoBookingStatusSchema } from "../../utils/zod";


// 1. Create multiple student bookings.
// 2. Update booking status (admin).
// 3. Reschedule a booking (admin).
// 4. Query and filter bookings (admin).


// - [ ] Valid guest booking with one student.
// - [ ] Valid guest booking with multiple students.
// - [ ] Invalid email.
// - [ ] Invalid MongoDB ObjectId.
// - [ ] Student age below 4 or above 18.
// - [ ] Empty students array.
// - [ ] More than 8 students.


// Create demo booking

const createDemoBooking = async (req: Request, res: Response) => {
    const { data, error } = demoBookingBase.safeParse(req.body);
    if (error) {
        return res.status(400).json({ message: "Validation error", error: error.issues });
    }

    const { demoSlotId, courseId, students, parentName, parentEmail, parentPhone, message } = data;
    const session = await mongoose.startSession();
    try {
        const references = await session.withTransaction(async () => {
            const slot = await DemoSlot.findOneAndUpdate(
                {
                    _id: demoSlotId,
                    courseId,
                    demoSlotStatus: DemoSlotStatus.SCHEDULED,
                    startAt: { $gt: new Date() },
                    $expr: { $lte: [{ $add: ["$bookedCount", students.length] }, "$capacity"] },
                },
                { $inc: { bookedCount: students.length } },
                { session, returnDocument: "after" }
            );
            if (!slot) {
                return null;
            }

            const bookings = students.map((student) => ({
                demoSlotId: slot._id,
                courseId: slot.courseId,
                ...student,
                parentName,
                parentEmail,
                parentPhone,
                message,
                bookingReference: randomUUID(),
            }));
            await DemoBooking.insertMany(bookings, { session });
            return bookings.map((booking) => booking.bookingReference);
        });

        if (!references) {
            return res.status(409).json({ message: "Demo slot is unavailable or has insufficient capacity" });
        }

        return res.status(201).json({
            message: "Demo bookings created successfully",
            bookingReferences: references,
        });
    } finally {
        await session.endSession();
    }
};

// Get all demo bookings (admin)
const getAllDemoBookings = async (req: Request, res: Response) => {
    const bookings = await DemoBooking.find() // .populate("demoSlotId").populate("courseId");
    if (bookings.length === 0) {
        return res.status(404).json({ message: "No demo bookings found" });
    }
    return res.status(200).json({
        message: "Demo bookings retrieved successfully",
        data: bookings
    })
}

// Get demo booking by ID (admin)
const getDemoBookingById = async (req: Request, res: Response) => {
    const { bookingId } = req.params;
    if (!bookingId || !isValidObjectId(bookingId)) {
        return res.status(400).json({ message: "Invalid booking ID" });
    }
    const booking = await DemoBooking.findById(bookingId);
    if (!booking) {
        return res.status(404).json({ message: "Demo booking not found" });
    }
    return res.status(200).json({
        message: "Demo booking retrieved successfully",
        data: booking
    })
};

// Update booking status (admin)
const updateBookingStatus = async (req: Request, res: Response) => {
    const { bookingId } = req.params;
    if (!bookingId || !isValidObjectId(bookingId)) {
        return res.status(400).json({ message: "Invalid booking ID" });
    }

    const { data, error } = updateDemoBookingStatusSchema.safeParse(req.body);
    if (error) {
        return res.status(400).json({ message: "Validation error", error: error.issues });
    }

    const releasesSeat = (status: DemoBookingStatus) =>
        status === DemoBookingStatus.REJECTED || status === DemoBookingStatus.CANCELLED;

    const session = await mongoose.startSession();
    try {
        const result = await session.withTransaction(async () => {
            const booking = await DemoBooking.findById(bookingId).session(session);
            if (!booking) {
                return "not_found";
            }

            const wasReleased = releasesSeat(booking.bookingStatus);
            const willBeReleased = releasesSeat(data.bookingStatus);
            if (wasReleased !== willBeReleased) {
                const slot = await DemoSlot.findOneAndUpdate(
                    {
                        _id: booking.demoSlotId,
                        ...(wasReleased
                            ? { $expr: { $lt: ["$bookedCount", "$capacity"] } }
                            : { bookedCount: { $gt: 0 } }),
                    },
                    { $inc: { bookedCount: wasReleased ? 1 : -1 } },
                    { session, returnDocument: "after" }
                );
                if (!slot) {
                    return "slot_conflict";
                }
            }

            booking.bookingStatus = data.bookingStatus;
            await booking.save({ session });
            return "updated";
        });

        if (result === "not_found") {
            return res.status(404).json({ message: "Demo booking not found" });
        }
        if (result === "slot_conflict") {
            return res.status(409).json({ message: "Demo slot is unavailable or has inconsistent capacity" });
        }
        return res.status(200).json({ message: "Demo booking status updated successfully" });
    } finally {
        await session.endSession();
    }
};

// Reschedule a booking (admin)
class OldSlotUnavailableError extends Error { }

const rescheduleDemoBooking = async (req: Request, res: Response) => {
    const { bookingId } = req.params;
    const { newDemoSlot } = req.body ?? {};
    if (!bookingId || !isValidObjectId(bookingId)) {
        return res.status(400).json({ message: "Invalid booking ID" });
    }
    if (typeof newDemoSlot !== "string" || !isValidObjectId(newDemoSlot)) {
        return res.status(400).json({ message: "Invalid new demo slot ID" });
    }

    const newSlotId = new mongoose.Types.ObjectId(newDemoSlot);
    const session = await mongoose.startSession();
    try {
        const result = await session.withTransaction(async () => {
            const booking = await DemoBooking.findById(bookingId).session(session);
            if (!booking) {
                return "not_found";
            }
            if (booking.bookingStatus !== DemoBookingStatus.PENDING &&
                booking.bookingStatus !== DemoBookingStatus.CONFIRMED &&
                booking.bookingStatus !== DemoBookingStatus.RESCHEDULED) {
                return "not_reschedulable";
            }
            if (booking.demoSlotId.equals(newSlotId)) {
                return "same_slot";
            }

            const oldSlotId = booking.demoSlotId;
            const now = new Date();
            const oldSlot = await DemoSlot.findOne({
                _id: oldSlotId,
                startAt: { $gt: now },
                demoSlotStatus: { $ne: DemoSlotStatus.COMPLETED },
                bookedCount: { $gt: 0 },
            }).session(session);
            if (!oldSlot) {
                return "not_reschedulable";
            }

            const newSlot = await DemoSlot.findOneAndUpdate(
                {
                    _id: newSlotId,
                    courseId: booking.courseId,
                    demoSlotStatus: DemoSlotStatus.SCHEDULED,
                    startAt: { $gt: now },
                    $expr: { $lt: ["$bookedCount", "$capacity"] },
                },
                { $inc: { bookedCount: 1 } },
                { session, returnDocument: "after" }
            );
            if (!newSlot) {
                return "new_slot_unavailable";
            }

            booking.demoSlotId = newSlotId;
            booking.bookingStatus = DemoBookingStatus.RESCHEDULED;
            await booking.save({ session });

            const released = await DemoSlot.findOneAndUpdate(
                {
                    _id: oldSlotId,
                    startAt: { $gt: now },
                    demoSlotStatus: { $ne: DemoSlotStatus.COMPLETED },
                    bookedCount: { $gt: 0 },
                },
                { $inc: { bookedCount: -1 } },
                { session, returnDocument: "after" }
            );
            if (!released) {
                throw new OldSlotUnavailableError("Original demo slot is unavailable");
            }
            return "rescheduled";
        });

        if (result === "not_found") {
            return res.status(404).json({ message: "Demo booking not found" });
        }
        if (result !== "rescheduled") {
            return res.status(409).json({ message: "Booking cannot be rescheduled or the new slot is unavailable" });
        }
        return res.status(200).json({ message: "Demo booking rescheduled successfully" });
    } catch (error) {
        if (error instanceof OldSlotUnavailableError) {
            return res.status(409).json({ message: error.message });
        }
        throw error;
    } finally {
        await session.endSession();
    }
};

// Query and filter bookings (admin).


export { createDemoBooking, updateBookingStatus, getAllDemoBookings, getDemoBookingById, rescheduleDemoBooking };