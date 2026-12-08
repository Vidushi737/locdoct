import { z } from "zod";

export const patientProfileSchema = z.object({
  full_name: z.string().trim().min(2, "Full name must be at least 2 characters").max(160),
  date_of_birth: z.string().optional().or(z.literal("")),
  gender: z.string().max(32).optional().or(z.literal("")),
  blood_group: z.string().max(8).optional().or(z.literal("")),
  address_line1: z.string().max(500).optional().or(z.literal("")),
  city: z.string().max(100).optional().or(z.literal("")),
  postal_code: z.string().max(20).optional().or(z.literal("")),
  medical_history_summary: z.string().max(4000).optional().or(z.literal("")),
});

export const locationSchema = z.object({
  lat: z.coerce.number().min(-90, "Latitude must be >= -90").max(90, "Latitude must be <= 90"),
  lng: z.coerce.number().min(-180, "Longitude must be >= -180").max(180, "Longitude must be <= 180"),
});

export const allergySchema = z.object({
  allergen: z.string().trim().min(1, "Allergen is required").max(160),
  reaction: z.string().max(500).optional().or(z.literal("")),
  severity: z.enum(["MILD", "MODERATE", "SEVERE"]).optional(),
});

export const emergencyContactSchema = z.object({
  name: z.string().trim().min(2, "Name is required").max(160),
  relationship: z.string().trim().min(2, "Relationship is required").max(80),
  phone: z
    .string()
    .trim()
    .regex(/^\+?[\d\s\-()]{8,20}$/, "Enter a valid phone number (8-15 digits)"),
});

export const doctorProfileSchema = z.object({
  full_name: z.string().trim().min(2, "Full name is required").max(160),
  specialization: z.string().trim().min(2, "Specialization is required").max(120),
  registration_number: z.string().max(80).optional().or(z.literal("")),
  registration_council: z.string().max(120).optional().or(z.literal("")),
  experience_years: z.coerce.number().int().min(0).max(80),
  bio: z.string().max(4000).optional().or(z.literal("")),
});

export const qualificationSchema = z.object({
  degree: z.string().trim().min(1, "Degree is required").max(120),
  institution: z.string().trim().min(2, "Institution is required").max(200),
  completion_year: z.coerce.number().int().min(1950).max(2100).optional().or(z.nan()),
});

export type PatientProfileFormValues = z.infer<typeof patientProfileSchema>;
export type LocationFormValues = z.infer<typeof locationSchema>;
export type AllergyFormValues = z.infer<typeof allergySchema>;
export type EmergencyContactFormValues = z.infer<typeof emergencyContactSchema>;
export type DoctorProfileFormValues = z.infer<typeof doctorProfileSchema>;
export type QualificationFormValues = z.infer<typeof qualificationSchema>;
