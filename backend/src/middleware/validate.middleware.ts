import type { NextFunction, Request, Response } from "express";
import type { ZodSchema } from "zod";

interface ValidationTargets {
  body?: ZodSchema;
  query?: ZodSchema;
  params?: ZodSchema;
}

export function validateRequest(targets: ValidationTargets) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    try {
      if (targets.params) {
        req.params = targets.params.parse(req.params) as never;
      }
      if (targets.query) {
        req.query = targets.query.parse(req.query) as never;
      }
      if (targets.body) {
        req.body = targets.body.parse(req.body);
      }
      next();
    } catch (err) {
      next(err);
    }
  };
}
