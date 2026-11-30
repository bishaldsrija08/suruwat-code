// Routes here
import express from 'express';
import demoScheduleController from '../../controllers/b2c/demoScheduleController';

const router = express.Router();
router.route("/demo-schedule").post(demoScheduleController.createRecurringSchedule);
router.route("/demo-schedule/:scheduleId").get(demoScheduleController.getScheduleDetails).delete(demoScheduleController.deleteSchedule);


export = router;