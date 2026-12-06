// Routes here
import express from 'express';
import { courseApplication, deleteCourseApplicationById, getAllCourseApplications, getCourseApplicationById, updateApplicationStatusById, updateCourseApplicationById } from '../../controllers/b2c/courseApplicationController';
const router = express.Router();
router.route("/course-applications").post(courseApplication).get(getAllCourseApplications);
router.route("/course-applications/:id").get(getCourseApplicationById).patch(updateCourseApplicationById).delete(deleteCourseApplicationById);
router.route("/course-applications/:id/status").patch(updateApplicationStatusById);


export = router;