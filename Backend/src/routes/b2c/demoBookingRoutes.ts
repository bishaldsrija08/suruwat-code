import express from "express";
import { createDemoBooking } from "../../controllers/b2c/demoBookingController";

const router = express.Router();
router.post("/demo-bookings", createDemoBooking);

export = router;
