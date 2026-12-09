import {
  Bell,
  Building2,
  CalendarClock,
  CalendarDays,
  FilePlus2,
  LayoutDashboard,
  Pill,
  Settings,
  UserCheck,
  Users,
} from "lucide-react";
import { Outlet } from "react-router-dom";
import { RolePortalShell, type PortalNavItem } from "../components/RolePortalShell";

const doctorNav: PortalNavItem[] = [
  { to: "/doctor/dashboard", label: "Overview", icon: LayoutDashboard },
  { to: "/doctor/appointments", label: "Appointments", icon: CalendarDays },
  { to: "/doctor/patients", label: "Patients", icon: Users },
  { to: "/doctor/schedules", label: "My Availability", icon: CalendarClock },
  { to: "/doctor/chambers", label: "Clinic Profile", icon: Building2 },
  { to: "/doctor/onboarding", label: "My Profile", icon: UserCheck },
  { to: "/doctor/consultations", label: "Consultations", icon: FilePlus2 },
  { to: "/medfind", label: "MedFind", icon: Pill },
  { to: "/doctor/notifications", label: "Notifications", icon: Bell },
  { to: "/doctor/settings", label: "Settings", icon: Settings },
];

export function DoctorLayout() {
  return (
    <RolePortalShell
      roleLabel="Doctor"
      accent="violet"
      homePath="/doctor/dashboard"
      navLabel="Doctor navigation"
      navItems={doctorNav}
    >
      <Outlet />
    </RolePortalShell>
  );
}
