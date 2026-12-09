import {
  Bell,
  CalendarDays,
  FileText,
  FolderLock,
  History,
  LayoutDashboard,
  Pill,
  Search,
  Settings,
  UserRound,
} from "lucide-react";
import { Outlet } from "react-router-dom";
import { RolePortalShell, type PortalNavItem } from "../components/RolePortalShell";

const patientNav: PortalNavItem[] = [
  { to: "/patient/dashboard", label: "Overview", icon: LayoutDashboard },
  { to: "/doctors", label: "Find Doctors", icon: Search },
  { to: "/patient/appointments", label: "My Appointments", icon: CalendarDays },
  { to: "/patient/history", label: "Appointment History", icon: History },
  { to: "/patient/prescriptions", label: "Prescriptions", icon: FileText },
  { to: "/patient/records", label: "Medical Records", icon: FolderLock },
  { to: "/medfind", label: "MedFind", icon: Pill },
  { to: "/patient/profile", label: "My Profile", icon: UserRound },
  { to: "/patient/notifications", label: "Notifications", icon: Bell },
  { to: "/patient/settings", label: "Settings", icon: Settings },
];

export function PatientLayout() {
  return (
    <RolePortalShell
      roleLabel="Patient"
      accent="cyan"
      homePath="/patient/dashboard"
      navLabel="Patient navigation"
      navItems={patientNav}
    >
      <Outlet />
    </RolePortalShell>
  );
}
