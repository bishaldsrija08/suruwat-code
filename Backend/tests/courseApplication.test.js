const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const Course = require("../dist/src/models/courses/course.model").default;
const CourseApplication = require("../dist/src/models/applications/courseApplication.model").default;
const { courseApplication } = require("../dist/src/controllers/b2c/courseApplicationController");

test("course applications look up the course by its MongoDB ID", async () => {
    const courseId = "6b09b0dc5c24ae73ead3b4e7";
    const body = {
        studentName: "Sita Thapa",
        studentDateOfBirth: "2015-08-20",
        studentAge: 11,
        parentName: "Mina Thapa",
        parentEmail: "mina.thapa@example.com",
        parentPhone: "+9779801234567",
        courseId,
    };
    const originalCourseFindOne = Course.collection.findOne;
    const originalApplicationFindOne = CourseApplication.findOne;
    const originalCreate = CourseApplication.create;
    let courseExists = true;
    let created;
    Course.collection.findOne = async (filter) => {
        assert.ok(filter._id instanceof mongoose.Types.ObjectId);
        assert.equal(filter._id.toString(), courseId);
        return courseExists ? { _id: filter._id } : null;
    };
    CourseApplication.findOne = async () => null;
    CourseApplication.create = async (application) => { created = application; };

    const response = () => ({
        statusCode: 0,
        body: null,
        status(code) { this.statusCode = code; return this; },
        json(data) { this.body = data; return this; },
    });

    try {
        const found = response();
        await courseApplication({ body }, found);
        assert.equal(found.statusCode, 201);
        assert.equal(created.courseId, courseId);

        courseExists = false;
        created = undefined;
        const missing = response();
        await courseApplication({ body }, missing);
        assert.equal(missing.statusCode, 404);
        assert.equal(missing.body.error, "Course ID does not exist");
        assert.equal(created, undefined);
    } finally {
        Course.collection.findOne = originalCourseFindOne;
        CourseApplication.findOne = originalApplicationFindOne;
        CourseApplication.create = originalCreate;
    }
});
