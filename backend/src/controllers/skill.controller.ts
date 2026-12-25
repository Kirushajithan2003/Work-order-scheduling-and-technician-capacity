import type { NextFunction, Request, Response } from "express";
import { skillService } from "../services/skill.service";

export const skillController = {
  async list(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const skills = await skillService.listSkills();
      res.status(200).json({ skills });
    } catch (err) {
      next(err);
    }
  },

  async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const skill = await skillService.createSkill(req.body);
      res.status(201).json({ skill });
    } catch (err) {
      next(err);
    }
  }
};
