import { Router } from "express";
import { capacityController } from "../controllers/capacity.controller";
import { scheduleController } from "../controllers/schedule.controller";
import { workOrderController } from "../controllers/workOrder.controller";
import { workflowController } from "../controllers/workflow.controller";
import { authenticateJWT, authorizeRoles } from "../middleware/auth.middleware";
import { validateRequest } from "../middleware/validate.middleware";
import { unassignedWorkOrdersQuerySchema } from "../validators/capacity.validator";
import {
  assignWorkOrderSchema,
  rescheduleWorkOrderSchema,
  workOrderScheduleQuerySchema
} from "../validators/schedule.validator";
import {
  cancelWorkOrderSchema,
  completeWorkOrderSchema,
  progressWorkOrderSchema
} from "../validators/workflow.validator";
import {
  createWorkOrderSchema,
  listWorkOrdersQuerySchema,
  workOrderIdParamSchema
} from "../validators/workOrder.validator";

export const workOrderRouter = Router();

workOrderRouter.use(authenticateJWT);

workOrderRouter.post(
  "/",
  authorizeRoles("DISPATCHER"),
  validateRequest({ body: createWorkOrderSchema }),
  workOrderController.create
);

workOrderRouter.get(
  "/",
  authorizeRoles("DISPATCHER", "MANAGER", "TECHNICIAN"),
  validateRequest({ query: listWorkOrdersQuerySchema }),
  workOrderController.list
);

workOrderRouter.get(
  "/unassigned",
  authorizeRoles("DISPATCHER", "MANAGER"),
  validateRequest({ query: unassignedWorkOrdersQuerySchema }),
  capacityController.getUnassignedWorkOrders
);

workOrderRouter.get(
  "/:id",
  authorizeRoles("DISPATCHER", "MANAGER", "TECHNICIAN"),
  validateRequest({ params: workOrderIdParamSchema }),
  workOrderController.getById
);

workOrderRouter.post(
  "/:id/assign",
  authorizeRoles("DISPATCHER"),
  validateRequest({ params: workOrderIdParamSchema, body: assignWorkOrderSchema }),
  scheduleController.assign
);

workOrderRouter.post(
  "/:id/reschedule",
  authorizeRoles("DISPATCHER"),
  validateRequest({ params: workOrderIdParamSchema, body: rescheduleWorkOrderSchema }),
  scheduleController.reschedule
);

workOrderRouter.get(
  "/:id/schedule",
  authorizeRoles("DISPATCHER", "MANAGER", "TECHNICIAN"),
  validateRequest({
    params: workOrderIdParamSchema,
    query: workOrderScheduleQuerySchema
  }),
  scheduleController.getWorkOrderSchedule
);

workOrderRouter.post(
  "/:id/start",
  authorizeRoles("TECHNICIAN"),
  validateRequest({ params: workOrderIdParamSchema }),
  workflowController.start
);

workOrderRouter.post(
  "/:id/progress",
  authorizeRoles("TECHNICIAN"),
  validateRequest({
    params: workOrderIdParamSchema,
    body: progressWorkOrderSchema
  }),
  workflowController.progress
);

workOrderRouter.post(
  "/:id/complete",
  authorizeRoles("TECHNICIAN"),
  validateRequest({
    params: workOrderIdParamSchema,
    body: completeWorkOrderSchema
  }),
  workflowController.complete
);

workOrderRouter.post(
  "/:id/cancel",
  authorizeRoles("DISPATCHER"),
  validateRequest({
    params: workOrderIdParamSchema,
    body: cancelWorkOrderSchema
  }),
  workflowController.cancel
);
