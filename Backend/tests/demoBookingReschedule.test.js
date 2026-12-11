require("ts-node/register");

const assert = require("node:assert/strict");
const { test } = require("node:test");
const mongoose = require("mongoose");
const DemoBooking = require("../src/models/bookings/demoBooking.model").default;
const DemoSlot = require("../src/models/bookings/demoSlot.model").default;
const { rescheduleDemoBooking, updateBookingStatus } = require("../src/controllers/b2c/demoBookingController");
const { updateDemoBookingStatusSchema } = require("../src/utils/zod");

const bookingId = "507f1f77bcf86cd799439011";
const oldId = new mongoose.Types.ObjectId("507f1f77bcf86cd799439012");
const newId = new mongoose.Types.ObjectId("507f1f77bcf86cd799439013");
const courseId = new mongoose.Types.ObjectId("507f1f77bcf86cd799439014");

async function run({ status = "confirmed", newSlot = newId.toString(), missing = false,
    oldAvailable = true, newAvailable = true, releaseAvailable = true } = {}) {
    const originals = {
        startSession: mongoose.startSession,
        findBooking: DemoBooking.findById,
        findSlot: DemoSlot.findOne,
        updateSlot: DemoSlot.findOneAndUpdate,
    };
    const state = { bookingSlot: oldId, bookingStatus: status, oldCount: 1, newCount: 0 };
    const calls = { updates: [], ended: false, aborted: false };
    const booking = {
        demoSlotId: oldId,
        courseId,
        bookingStatus: status,
        async save() {
            state.bookingSlot = this.demoSlotId;
            state.bookingStatus = this.bookingStatus;
        },
    };
    const session = {
        async withTransaction(callback) {
            const before = { ...state };
            try {
                return await callback();
            } catch (error) {
                Object.assign(state, before);
                calls.aborted = true;
                throw error;
            }
        },
        async endSession() { calls.ended = true; },
    };
    mongoose.startSession = async () => session;
    DemoBooking.findById = () => ({ session: async () => missing ? null : booking });
    DemoSlot.findOne = (filter) => {
        calls.oldFilter = filter;
        return { session: async () => oldAvailable ? {} : null };
    };
    DemoSlot.findOneAndUpdate = async (filter, update, options) => {
        calls.updates.push({ filter, update, options });
        if (filter._id.equals(newId)) {
            if (!newAvailable) return null;
            state.newCount++;
        } else {
            if (!releaseAvailable) return null;
            state.oldCount--;
        }
        return {};
    };
    const res = {
        status(code) { this.statusCode = code; return this; },
        json(data) { this.body = data; return this; },
    };
    try {
        await rescheduleDemoBooking({ params: { bookingId }, body: { newDemoSlot: newSlot } }, res);
        return { res, booking, calls, state };
    } finally {
        mongoose.startSession = originals.startSession;
        DemoBooking.findById = originals.findBooking;
        DemoSlot.findOne = originals.findSlot;
        DemoSlot.findOneAndUpdate = originals.updateSlot;
    }
}

test("rejects invalid IDs, missing bookings, and ineligible bookings", async () => {
    assert.equal((await run({ newSlot: "invalid" })).res.statusCode, 400);
    assert.equal((await run({ missing: true })).res.statusCode, 404);
    for (const status of ["cancelled", "rejected", "completed", "no_show"]) {
        const result = await run({ status });
        assert.equal(result.res.statusCode, 409);
        assert.equal(result.calls.updates.length, 0);
    }
    assert.equal((await run({ newSlot: oldId.toString() })).res.statusCode, 409);
    assert.equal((await run({ oldAvailable: false })).res.statusCode, 409);
});

test("reschedules atomically and updates confirmed status", async () => {
    const { res, booking, calls, state } = await run();
    assert.equal(res.statusCode, 200);
    assert.equal(booking.bookingStatus, "rescheduled");
    assert.equal(state.bookingStatus, "rescheduled");
    assert.ok(state.bookingSlot.equals(newId));
    assert.equal(state.oldCount, 0);
    assert.equal(state.newCount, 1);
    assert.equal(calls.updates.length, 2);
    const [reserve, release] = calls.updates;
    assert.ok(reserve.filter.courseId.equals(courseId));
    assert.equal(reserve.filter.demoSlotStatus, "scheduled");
    assert.ok(reserve.filter.startAt.$gt instanceof Date);
    assert.deepEqual(reserve.filter.$expr, { $lt: ["$bookedCount", "$capacity"] });
    assert.equal(reserve.update.$inc.bookedCount, 1);
    assert.deepEqual(release.filter.bookedCount, { $gt: 0 });
    assert.equal(release.update.$inc.bookedCount, -1);
    assert.ok(reserve.options.session);
    assert.equal(reserve.options.session, release.options.session);
    assert.equal(calls.ended, true);
});

test("pending and already rescheduled bookings can be rescheduled", async () => {
    for (const status of ["pending", "rescheduled"]) {
        const { res, state } = await run({ status });
        assert.equal(res.statusCode, 200);
        assert.equal(state.bookingStatus, "rescheduled");
    }
});

test("unavailable new slot leaves the old reservation unchanged", async () => {
    const { res, calls, state } = await run({ newAvailable: false });
    assert.equal(res.statusCode, 409);
    assert.ok(state.bookingSlot.equals(oldId));
    assert.equal(state.bookingStatus, "confirmed");
    assert.equal(state.oldCount, 1);
    assert.equal(state.newCount, 0);
    assert.equal(calls.updates.length, 1);
});

test("failure to release the old slot aborts the transaction", async () => {
    const { res, calls, state } = await run({ releaseAvailable: false });
    assert.equal(res.statusCode, 409);
    assert.equal(calls.aborted, true);
    assert.ok(state.bookingSlot.equals(oldId));
    assert.equal(state.bookingStatus, "confirmed");
    assert.equal(state.oldCount, 1);
    assert.equal(state.newCount, 0);
});

test("rescheduled status is valid and cancelling releases its seat", async () => {
    assert.equal(updateDemoBookingStatusSchema.safeParse({ bookingStatus: "rescheduled" }).success, true);
    const originalStartSession = mongoose.startSession;
    const originalFindBooking = DemoBooking.findById;
    const originalUpdateSlot = DemoSlot.findOneAndUpdate;
    const booking = { demoSlotId: oldId, bookingStatus: "rescheduled", async save() {} };
    let increment;
    mongoose.startSession = async () => ({
        async withTransaction(callback) { return callback(); },
        async endSession() {},
    });
    DemoBooking.findById = () => ({ session: async () => booking });
    DemoSlot.findOneAndUpdate = async (filter, update) => {
        increment = update.$inc.bookedCount;
        return {};
    };
    const res = {
        status(code) { this.statusCode = code; return this; },
        json() { return this; },
    };
    try {
        await updateBookingStatus({ params: { bookingId }, body: { bookingStatus: "cancelled" } }, res);
        assert.equal(res.statusCode, 200);
        assert.equal(increment, -1);
        assert.equal(booking.bookingStatus, "cancelled");
    } finally {
        mongoose.startSession = originalStartSession;
        DemoBooking.findById = originalFindBooking;
        DemoSlot.findOneAndUpdate = originalUpdateSlot;
    }
});
