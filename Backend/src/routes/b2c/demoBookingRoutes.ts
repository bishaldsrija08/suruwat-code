import express from "express";
import { createDemoBooking, getAllDemoBookings, getDemoBookingById, rescheduleDemoBooking, updateBookingStatus } from "../../controllers/b2c/demoBookingController";

const router = express.Router();
router.route("/demo-booking").post(createDemoBooking).get(getAllDemoBookings);
router.route("/demo-booking/:bookingId").get(getDemoBookingById);
router.route("/demo-booking/:bookingId/status").patch(updateBookingStatus);
router.route("/demo-booking/:bookingId/reschedule").patch(rescheduleDemoBooking);

export = router;