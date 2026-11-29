// Routes here
import express from 'express';
import { changeDemoSlotStatus, createDemoSlot, deleteDemoSlot, getAllDemoSlots, getAvailableDemoSlotsForCourse, getDemoSlotById, getPublicSlotDetails, updateDemoSlot, updateGroupSlotCapacity } from '../../controllers/b2c/demoSlotController';


const router = express.Router();
router.route("/demo-slots").post(createDemoSlot).get(getAllDemoSlots);
router.route("/demo-slots/:slotId").get(getDemoSlotById).patch(updateDemoSlot).delete(deleteDemoSlot);
router.route("/demo-slots/:slotId/status").patch(changeDemoSlotStatus);
router.route("/demo-slots/:slotId/capacity").patch(updateGroupSlotCapacity);
router.route("/demo-slots/course/:courseId").get(getAvailableDemoSlotsForCourse);
router.route("/demo-slots/:slotId/details").get(getPublicSlotDetails);

export = router;