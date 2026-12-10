// Capacity management
// - Two children mean two reserved seats.
// - Group capacity defaults to 5.
// - One-to-one capacity remains 1, so a parent cannot book two children into a one-to-one slot.
// - Pending and confirmed bookings occupy seats.
// - Rejected and cancelled bookings release seats.

import { Request, Response } from "express";
import mongoose from "mongoose";
import { randomUUID } from "crypto";
import DemoBooking from "../../models/bookings/demoBooking.model";
import DemoSlot, { DemoSlotStatus } from "../../models/bookings/demoSlot.model";
import { demoBookingBase } from "../../utils/zod";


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

export { createDemoBooking };