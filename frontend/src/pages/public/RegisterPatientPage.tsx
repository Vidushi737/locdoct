import { RegisterForm } from "../../components/RegisterForm";
import { useAuth } from "../../context/AuthContext";

export function RegisterPatientPage() {
  const { registerPatient, registerWithNeonAuth } = useAuth();
  return (
    <RegisterForm
      title="Create Patient Account"
      subtitle="Book appointments, view prescriptions, and search MedFind."
      submitLabel="Register as Patient"
      alternateLinkTo="/register/doctor"
      alternateLinkLabel="Register as Doctor"
      onRegister={registerPatient}
      onNeonRegister={(values) => registerWithNeonAuth({ ...values, role: "PATIENT" })}
      redirectTo="/patient/dashboard"
    />
  );
}
