import type { NextFunction, Request, Response } from "express";
import { capacityService } from "../services/capacity.service";
import type {
  CapacityBoardQuery,
  UnassignedWorkOrdersQuery,
  WorkloadQuery
} from "../validators/capacity.validator";

export const capacityController = {
  async getWorkload(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const query = req.query as unknown as WorkloadQuery;
      const result = await capacityService.getWorkloadSummary(query);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  },

  async getCapacityBoard(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const query = req.query as unknown as CapacityBoardQuery;
      const result = await capacityService.getCapacityBoard(query);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  },

  async getUnassignedWorkOrders(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const query = req.query as unknown as UnassignedWorkOrdersQuery;
      const result = await capacityService.getUnassignedWorkOrders(query);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  }
};
