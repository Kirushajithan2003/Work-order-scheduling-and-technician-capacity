import type { NextFunction, Request, Response } from "express";
import { workflowService } from "../services/workflow.service";

export const workflowController = {
  async listTechnicianOrders(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const workOrders = await workflowService.listTechnicianWorkOrders(req.user!);
      res.status(200).json({ workOrders });
    } catch (err) {
      next(err);
    }
  },

  async start(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const workOrder = await workflowService.startWorkOrder(req.params.id, req.user!);
      res.status(200).json({ workOrder });
    } catch (err) {
      next(err);
    }
  },

  async progress(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const workOrder = await workflowService.recordProgress(
        req.params.id,
        req.body,
        req.user!
      );
      res.status(200).json({ workOrder });
    } catch (err) {
      next(err);
    }
  },

  async complete(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const workOrder = await workflowService.completeWorkOrder(
        req.params.id,
        req.body,
        req.user!
      );
      res.status(200).json({ workOrder });
    } catch (err) {
      next(err);
    }
  },

  async cancel(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const workOrder = await workflowService.cancelWorkOrder(
        req.params.id,
        req.body ?? {},
        req.user!
      );
      res.status(200).json({ workOrder });
    } catch (err) {
      next(err);
    }
  }
};
