import { RegisterForm } from "../../components/RegisterForm";
import { useAuth } from "../../context/AuthContext";

export function RegisterDoctorPage() {
  const { registerDoctor, registerWithNeonAuth } = useAuth();
  return (
    <RegisterForm
      title="Create Doctor Account (Step 1)"
      subtitle="Set up your independent practice account. Verification onboarding follows in Phase 3."
      submitLabel="Register as Doctor"
      alternateLinkTo="/register/patient"
      alternateLinkLabel="Register as Patient"
      onRegister={registerDoctor}
      onNeonRegister={(values) => registerWithNeonAuth({ ...values, role: "DOCTOR" })}
      redirectTo="/doctor/dashboard"
    />
  );
}
