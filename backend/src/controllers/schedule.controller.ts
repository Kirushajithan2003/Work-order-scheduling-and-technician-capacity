import type { NextFunction, Request, Response } from "express";
import { schedulingService } from "../services/scheduling.service";
import type { ListScheduleEventsQuery } from "../validators/schedule.validator";

export const scheduleController = {
  async assign(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const workOrder = await schedulingService.assignWorkOrder(
        req.params.id,
        req.body,
        req.user!
      );
      res.status(200).json({ workOrder });
    } catch (err) {
      next(err);
    }
  },

  async reschedule(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const workOrder = await schedulingService.rescheduleWorkOrder(
        req.params.id,
        req.body,
        req.user!
      );
      res.status(200).json({ workOrder });
    } catch (err) {
      next(err);
    }
  },

  async getWorkOrderSchedule(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const schedule = await schedulingService.getWorkOrderSchedule(
        req.params.id,
        req.user!,
        req.query as { start?: string; end?: string }
      );
      res.status(200).json(schedule);
    } catch (err) {
      next(err);
    }
  },

  async listEvents(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const filters = req.query as unknown as ListScheduleEventsQuery;
      const events = await schedulingService.listScheduleEvents(filters);
      res.status(200).json({ events });
    } catch (err) {
      next(err);
    }
  }
};
