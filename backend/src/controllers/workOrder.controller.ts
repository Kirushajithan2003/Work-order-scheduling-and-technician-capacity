import type { NextFunction, Request, Response } from "express";
import { workOrderService } from "../services/workOrder.service";
import type { ListWorkOrdersQuery } from "../validators/workOrder.validator";

export const workOrderController = {
  async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const workOrder = await workOrderService.createWorkOrder(req.body, req.user!);
      res.status(201).json({ workOrder });
    } catch (err) {
      next(err);
    }
  },

  async list(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const filters = req.query as unknown as ListWorkOrdersQuery;
      const workOrders = await workOrderService.listWorkOrders(filters, req.user!);
      res.status(200).json({ workOrders });
    } catch (err) {
      next(err);
    }
  },

  async getById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const workOrder = await workOrderService.getWorkOrderById(req.params.id, req.user!);
      res.status(200).json({ workOrder });
    } catch (err) {
      next(err);
    }
  }
};
