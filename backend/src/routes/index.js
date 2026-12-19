import { Router } from "express";
import authRoutes from "../modules/auth/auth.routes.js";
import staffRoutes from "../modules/staff/staff.routes.js";
import salaryRoutes from "../modules/salaries/salary.routes.js";
import bankAccountRoutes from "../modules/bank-accounts/bank-account.routes.js";
import pendingPaymentRoutes from "../modules/pending-payments/pending-payment.routes.js";
import sparePartRoutes from "../modules/spare-parts/spare-part.routes.js";
import ownVehicleRoutes from "../modules/own-vehicles/own-vehicle.routes.js";
import dieselRoutes from "../modules/diesel/diesel.routes.js";
import investmentRoutes from "../modules/investments/investment.routes.js";
import dashboardRoutes from "../modules/dashboard/dashboard.routes.js";
import uploadRoutes from "../modules/uploads/upload.routes.js";
import exportRoutes from "../modules/exports/exports.routes.js";
import notificationRoutes from "../modules/notifications/notifications.routes.js";
import healthRoutes from "../modules/health/health.routes.js";

const router = Router();

router.get("/", (_req, res) => {
  res.json({
    success: true,
    message: "Geo Shalmani TMS API",
    data: { version: "1.0.0", basePath: "/api/v1" },
  });
});

router.use("/health", healthRoutes);
router.use("/auth", authRoutes);
router.use("/staff", staffRoutes);
router.use("/", salaryRoutes);
router.use("/bank-accounts", bankAccountRoutes);
router.use("/pending-payments", pendingPaymentRoutes);
router.use("/spare-parts", sparePartRoutes);
router.use("/own-vehicles", ownVehicleRoutes);
router.use("/diesel", dieselRoutes);
router.use("/investments", investmentRoutes);
router.use("/dashboard", dashboardRoutes);
router.use("/uploads", uploadRoutes);
router.use("/exports", exportRoutes);
router.use("/notifications", notificationRoutes);

export default router;
