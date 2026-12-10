import express = require("express");
import courseCategoryRoutes = require("./routes/b2c/courseCategoryRoutes");
import courseRoutes = require("./routes/b2c/courseRoutes");
import instructorRoutes = require("./routes/b2c/instructorRoutes");
import courseInquiryRoutes = require("./routes/b2c/courseInquiryRoutes");
import demoSlotRoutes = require("./routes/b2c/demoSlotRoutes");
import demoScheduleRoutes = require("./routes/b2c/demoScheduleRoutes");
import courseApplicationRoutes = require("./routes/b2c/courseApplicationRoutes");
import demoBookingRoutes = require("./routes/b2c/demoBookingRoutes");

const app = express();

// Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Routes starts

// Course category routes
app.use("/api/", courseCategoryRoutes)

// Course routes
app.use("/api/", courseRoutes)

// Instructor routes
app.use("/api/", instructorRoutes)

// Course inquiry routes
app.use("/api/", courseInquiryRoutes);

// Demo slot routes
app.use("/api/", demoSlotRoutes);

// Demo schedule routes
app.use("/api/", demoScheduleRoutes)

// Course application routes
app.use("/api/", courseApplicationRoutes)

// Demo booking routes
app.use("/api/", demoBookingRoutes);


// Routes ends

export = app;