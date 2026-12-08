import { z } from "zod";

export const healthReadySchema = z.object({
  status: z.enum(["ok", "degraded"]),
  app: z.string(),
  checks: z.object({
    db: z.string(),
    redis: z.string(),
  }),
  request_id: z.string().optional(),
});
