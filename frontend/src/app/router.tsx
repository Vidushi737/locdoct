import { createBrowserRouter, type RouteObject } from "react-router-dom";
import { NotFound } from "../components/NotFound";
import { ProtectedRoute } from "../components/ProtectedRoute";
import { RoleRoute } from "../components/RoleRoute";
import { DoctorLayout } from "../layouts/DoctorLayout";
import { PatientLayout } from "../layouts/PatientLayout";
import { PublicLayout } from "../layouts/PublicLayout";
import { DoctorAppointmentsPage } from "../pages/doctor/DoctorAppointmentsPage";
import { DoctorChambersPage } from "../pages/doctor/DoctorChambersPage";
import { DoctorDashboardPage } from "../pages/doctor/DoctorDashboardPage";
import { DoctorOnboardingPage } from "../pages/doctor/DoctorOnboardingPage";
import { DoctorSchedulesPage } from "../pages/doctor/DoctorSchedulesPage";
import { PatientAppointmentsPage } from "../pages/patient/PatientAppointmentsPage";
import { PatientDashboardPage } from "../pages/patient/PatientDashboardPage";
import { PatientProfilePage } from "../pages/patient/PatientProfilePage";
import { DoctorPublicProfilePage } from "../pages/public/DoctorPublicProfilePage";
import { DoctorSearchPage } from "../pages/public/DoctorSearchPage";
import { ForgotPasswordPage } from "../pages/public/ForgotPasswordPage";
import { HomePage } from "../pages/public/HomePage";
import { LegalInfoPage } from "../pages/public/LegalInfoPage";
import { LoginPage } from "../pages/public/LoginPage";
import { MedFindPage } from "../pages/public/MedFindPage";
import { PatientAppointmentHistoryPage } from "../pages/patient/PatientAppointmentHistoryPage";
import { PatientPrescriptionsPage } from "../pages/patient/PatientPrescriptionsPage";
import { PatientMedicalRecordsPage } from "../pages/patient/PatientMedicalRecordsPage";
import { DoctorConsultationsPage } from "../pages/doctor/DoctorConsultationsPage";
import { DoctorPatientsPage } from "../pages/doctor/DoctorPatientsPage";
import { AccountSettingsPage } from "../pages/shared/AccountSettingsPage";
import { NotificationsPage } from "../pages/shared/NotificationsPage";
import { RegisterDoctorPage } from "../pages/public/RegisterDoctorPage";
import { RegisterPatientPage } from "../pages/public/RegisterPatientPage";
import { RoleSelectionPage } from "../pages/public/RoleSelectionPage";
import { ResetPasswordPage } from "../pages/public/ResetPasswordPage";
import { SystemStatusPage } from "../pages/public/SystemStatusPage";
import { VerifyEmailPage } from "../pages/public/VerifyEmailPage";

export const appRoutes: RouteObject[] = [
  {
    element: <PublicLayout />,
    children: [
      { path: "/", element: <HomePage /> },
      { path: "/status", element: <SystemStatusPage /> },
      { path: "/login", element: <LoginPage /> },
      { path: "/register", element: <RoleSelectionPage /> },
      { path: "/register/patient", element: <RegisterPatientPage /> },
      { path: "/register/doctor", element: <RegisterDoctorPage /> },
      { path: "/privacy", element: <LegalInfoPage mode="privacy" /> },
      { path: "/terms", element: <LegalInfoPage mode="terms" /> },
      { path: "/forgot-password", element: <ForgotPasswordPage /> },
      { path: "/reset-password", element: <ResetPasswordPage /> },
      { path: "/verify-email", element: <VerifyEmailPage /> },
      { path: "/doctors", element: <DoctorSearchPage /> },
      { path: "/doctors/:id", element: <DoctorPublicProfilePage /> },
      {
        path: "/medfind",
        element: <MedFindPage />,
      },
    ],
  },
  {
    element: <ProtectedRoute />,
    children: [
      {
        path: "/patient",
        element: <RoleRoute allowedRole="PATIENT" />,
        children: [
          {
            element: <PatientLayout />,
            children: [
              { path: "dashboard", element: <PatientDashboardPage /> },
              { path: "profile", element: <PatientProfilePage /> },
              { path: "appointments", element: <PatientAppointmentsPage /> },
              { path: "history", element: <PatientAppointmentHistoryPage /> },
              { path: "prescriptions", element: <PatientPrescriptionsPage /> },
              { path: "records", element: <PatientMedicalRecordsPage /> },
              { path: "notifications", element: <NotificationsPage /> },
              { path: "settings", element: <AccountSettingsPage /> },
            ],
          },
        ],
      },
      {
        path: "/doctor",
        element: <RoleRoute allowedRole="DOCTOR" />,
        children: [
          {
            element: <DoctorLayout />,
            children: [
              { path: "dashboard", element: <DoctorDashboardPage /> },
              { path: "onboarding", element: <DoctorOnboardingPage /> },
              { path: "profile", element: <DoctorOnboardingPage /> },
              { path: "chambers", element: <DoctorChambersPage /> },
              { path: "schedules", element: <DoctorSchedulesPage /> },
              { path: "appointments", element: <DoctorAppointmentsPage /> },
              { path: "consultations", element: <DoctorConsultationsPage /> },
              { path: "patients", element: <DoctorPatientsPage /> },
              { path: "notifications", element: <NotificationsPage /> },
              { path: "settings", element: <AccountSettingsPage /> },
            ],
          },
        ],
      },
    ],
  },
  { path: "*", element: <NotFound /> },
];

export const router = createBrowserRouter(appRoutes);
