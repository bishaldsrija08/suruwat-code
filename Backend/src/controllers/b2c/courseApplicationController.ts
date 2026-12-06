import { Request, Response } from "express";
import { courseApplicationSchema } from "../../utils/zod";
import CourseApplication from "../../models/applications/courseApplication.model";
import { isValidObjectId } from "mongoose";
import Course from "../../models/courses/course.model";

// create course application
const courseApplication = async (req: Request, res: Response) => {
    const { error, data } = courseApplicationSchema.safeParse(req.body);
    if (error) {
        return res.status(400).json({ error: error.issues });
    }
    const { studentName, studentDateOfBirth, studentAge, parentName, parentEmail, parentPhone, courseId, previousExperience, preferredSchedule, message } = data;

    if (!studentName || !studentDateOfBirth || !studentAge || !parentName || !parentEmail || !parentPhone || !courseId) {
        return res.status(400).json({ error: "Missing required fields" });
    }
   
    const isValidCourseId = isValidObjectId(courseId);
    if (!isValidCourseId) {
        return res.status(400).json({ error: "Invalid course ID" });
    }

    const isCourseIdExists = await Course.findById(courseId);
    if (!isCourseIdExists) {
        return res.status(404).json({ error: "Course ID does not exist" });
    }

    const existingApplication = await CourseApplication.findOne({ parentEmail, courseId });
    if (existingApplication) {
        return res.status(400).json({ error: "You have already applied for this course" });
    }

    await CourseApplication.create({
        studentName,
        studentDateOfBirth,
        studentAge,
        parentName,
        parentEmail,
        parentPhone,
        courseId,
        previousExperience,
        preferredSchedule,
        message
    })

    res.status(201).json({ message: "Course application created successfully" });
}

// get all course applications
const getAllCourseApplications = async (req: Request, res: Response) => {
    const courseApplications = await CourseApplication.find();
    if (courseApplications.length === 0) {
        return res.status(404).json({ error: "No course applications found" });
    }
    res.status(200).json({
        message: "Course applications retrieved successfully",
        data: courseApplications
    })
}

// get course application by id
const getCourseApplicationById = async (req: Request, res: Response) => {
    const { id } = req.params;
    if (!id) {
        return res.status(400).json({ error: "Course application ID is required" });
    }
    if (!isValidObjectId(id)) {
        return res.status(400).json({ error: "Invalid course application ID" });
    }
    const courseApplication = await CourseApplication.findById(id);
    if (!courseApplication) {
        return res.status(404).json({ error: "Course application not found" });
    }
    res.status(200).json({
        message: "Course application retrieved successfully",
        data: courseApplication
    })
}

// update course application by id
const updateCourseApplicationById = async (req: Request, res: Response) => {
    const { id } = req.params;
    if (!id) {
        return res.status(400).json({ error: "Course application ID is required" });
    }
    if (!isValidObjectId(id)) {
        return res.status(400).json({ error: "Invalid course application ID" });
    }

    const courseApplication = await CourseApplication.findById(id);
    if (!courseApplication) {
        return res.status(404).json({ error: "Course application not found" });
    }

    const { error, data } = courseApplicationSchema.partial().safeParse(req.body);
    if (error) {
        return res.status(400).json({ error: error.issues });
    }

    const { studentName, studentDateOfBirth, studentAge, parentName, parentEmail, parentPhone, courseId, previousExperience, preferredSchedule, message, applicationStatus, adminNotes } = data;
    if (!studentName || !studentDateOfBirth || !studentAge || !parentName || !parentEmail || !parentPhone || !courseId) {
        return res.status(400).json({ error: "Missing required fields" });
    }
    await CourseApplication.findByIdAndUpdate(id, {
        studentName,
        studentDateOfBirth,
        studentAge,
        parentName,
        parentEmail,
        parentPhone,
        courseId,
        previousExperience,
        preferredSchedule,
        message,
        applicationStatus,
        adminNotes
    }, { new: true });
    res.status(200).json({ message: "Course application updated successfully" });
}
// update application status by id
const updateApplicationStatusById = async (req: Request, res: Response) => {
    const { id } = req.params;
    if (!id) {
        return res.status(400).json({ error: "Course application ID is required" });
    }

    if (!isValidObjectId(id)) {
        return res.status(400).json({ error: "Invalid course application ID" });
    }

    const courseApplication = await CourseApplication.findById(id);
    if (!courseApplication) {
        return res.status(404).json({ error: "Course application not found" });
    }
    const { applicationStatus } = req.body;

    if (!applicationStatus) {
        return res.status(400).json({ error: "Application status is required" });
    }

    await CourseApplication.findByIdAndUpdate(id, { applicationStatus }, { new: true });
    res.status(200).json({ message: "Application status updated successfully" });
}

// delete course application by id
const deleteCourseApplicationById = async (req: Request, res: Response) => {
    const { id } = req.params;
    if (!id) {
        return res.status(400).json({ error: "Course application ID is required" });
    }

    if (!isValidObjectId(id)) {
        return res.status(400).json({ error: "Invalid course application ID" });
    }

    const courseApplication = await CourseApplication.findById(id);
    if (!courseApplication) {
        return res.status(404).json({ error: "Course application not found" });
    }

    await CourseApplication.findByIdAndDelete(id);
    res.status(200).json({ message: "Course application deleted successfully" });
}

export {
    courseApplication,
    getAllCourseApplications,
    updateCourseApplicationById,
    getCourseApplicationById,
    updateApplicationStatusById,
    deleteCourseApplicationById
}