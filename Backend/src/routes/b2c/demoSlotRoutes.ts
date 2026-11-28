// Routes here
import express from 'express';
import { createDemoSlot, getAllDemoSlots } from '../../controllers/b2c/demoSlotController';


const router = express.Router();
router.route("/demo-slots").post(createDemoSlot).get(getAllDemoSlots);


export = router;