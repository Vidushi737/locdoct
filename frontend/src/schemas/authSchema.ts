import { z } from "zod";

const passwordRule = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(128, "Password must be at most 128 characters")
  .refine((val) => /[A-Za-z]/.test(val) && /\d/.test(val), {
    message: "Password must include at least one letter and one number",
  });

export const loginSchema = z.object({
  email: z.string().trim().email("Enter a valid email address"),
  password: z.string().min(1, "Password is required"),
});

const baseRegisterFields = {
  full_name: z.string().trim().min(2, "Full name must be at least 2 characters").max(160),
  email: z.string().trim().email("Enter a valid email address"),
  phone: z
    .string()
    .trim()
    .regex(/^\+?[\d\s\-()]{8,20}$/, "Enter a valid phone number (8-15 digits)"),
  password: passwordRule,
  confirm_password: z.string().min(1, "Please confirm your password"),
};

export const registerSchema = z
  .object(baseRegisterFields)
  .refine((data) => data.password === data.confirm_password, {
    message: "Passwords do not match",
    path: ["confirm_password"],
  });

export const doctorRegisterSchema = z
  .object({
    ...baseRegisterFields,
    specialization: z.string().trim().min(2, "Enter your medical specialization").max(120),
    registration_number: z.string().trim().min(2, "Enter your medical registration number").max(100),
    clinic_name: z.string().trim().min(2, "Enter your clinic or chamber name").max(160),
    clinic_address: z.string().trim().min(4, "Enter your clinic address").max(240),
    clinic_formatted_address: z.string().trim().max(320).optional(),
    clinic_locality: z.string().trim().max(120).optional(),
    clinic_city: z.string().trim().max(100).optional(),
    clinic_state: z.string().trim().max(100).optional(),
    clinic_postal_code: z.string().trim().max(24).optional(),
    clinic_country: z.string().trim().max(100).optional(),
    clinic_lat: z.number().min(-90).max(90).optional(),
    clinic_lng: z.number().min(-180).max(180).optional(),
    clinic_osm_place_id: z.string().trim().max(160).optional(),
  })
  .refine((data) => data.password === data.confirm_password, {
    message: "Passwords do not match",
    path: ["confirm_password"],
  });

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email("Enter a valid email address"),
});

export const resetPasswordSchema = z.object({
  token: z.string().trim().min(10, "Reset token is required"),
  new_password: passwordRule,
});

export const verifyEmailSchema = z.object({
  token: z.string().trim().min(10, "Verification token is required"),
});

export type LoginFormValues = z.infer<typeof loginSchema>;
export type RegisterFormValues = z.infer<typeof registerSchema>;
export type DoctorRegisterFormValues = z.infer<typeof doctorRegisterSchema>;
export type ForgotPasswordFormValues = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordFormValues = z.infer<typeof resetPasswordSchema>;
export type VerifyEmailFormValues = z.infer<typeof verifyEmailSchema>;
