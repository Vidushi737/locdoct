import { z } from "zod";

export const chamberFormSchema = z.object({
  name: z.string().trim().min(2, "Chamber name must be at least 2 characters").max(160),
  address_line1: z.string().trim().min(3, "Address line 1 is required").max(240),
  address_line2: z.string().max(240).optional().or(z.literal("")),
  city: z.string().trim().min(2, "City is required").max(100),
  postal_code: z.string().trim().min(2, "Postal code is required").max(24),
  formatted_address: z.string().max(320).optional().or(z.literal("")),
  locality: z.string().max(120).optional().or(z.literal("")),
  state: z.string().max(100).optional().or(z.literal("")),
  country: z.string().max(100).optional().or(z.literal("")),
  osm_place_id: z.string().max(160).optional().or(z.literal("")),
  lat: z.coerce
    .number()
    .min(-90, "Latitude must be between -90 and 90")
    .max(90, "Latitude must be between -90 and 90"),
  lng: z.coerce
    .number()
    .min(-180, "Longitude must be between -180 and 180")
    .max(180, "Longitude must be between -180 and 180"),
  phone: z
    .string()
    .trim()
    .regex(/^\+?[\d\s\-()]{5,32}$/, "Enter a valid clinic phone number"),
  consultation_fee: z.coerce
    .number()
    .min(0, "Consultation fee cannot be negative")
    .max(1000000),
  currency: z
    .string()
    .trim()
    .length(3, "Use a 3-letter ISO currency code")
    .transform((v) => v.toUpperCase()),
  timezone: z.string().trim().min(1, "Timezone is required").max(64),
  slot_duration_minutes: z.coerce
    .number()
    .int()
    .min(5, "Slot duration must be between 5 and 240 minutes")
    .max(240, "Slot duration must be between 5 and 240 minutes"),
  notes: z.string().max(2000).optional().or(z.literal("")),
  is_active: z.boolean(),
});

export type ChamberFormValues = z.infer<typeof chamberFormSchema>;
