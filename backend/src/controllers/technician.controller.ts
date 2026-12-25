import type { NextFunction, Request, Response } from "express";
import { technicianService } from "../services/technician.service";
import type { ListTechniciansQuery } from "../validators/technician.validator";

export const technicianController = {
  async list(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const filters = req.query as unknown as ListTechniciansQuery;
      const technicians = await technicianService.listTechnicians(filters);
      res.status(200).json({ technicians });
    } catch (err) {
      next(err);
    }
  },

  async getById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const technician = await technicianService.getTechnicianById(req.params.id);
      res.status(200).json({ technician });
    } catch (err) {
      next(err);
    }
  },

  async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const technician = await technicianService.createTechnician(req.body);
      res.status(201).json({ technician });
    } catch (err) {
      next(err);
    }
  },

  async update(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const technician = await technicianService.updateTechnician(req.params.id, req.body);
      res.status(200).json({ technician });
    } catch (err) {
      next(err);
    }
  },

  async updateStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const technician = await technicianService.updateTechnicianStatus(
        req.params.id,
        req.body.isActive
      );
      res.status(200).json({ technician });
    } catch (err) {
      next(err);
    }
  }
};
