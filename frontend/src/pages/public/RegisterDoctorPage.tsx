import { RegisterForm } from "../../components/RegisterForm";
import { useAuth } from "../../context/AuthContext";

export function RegisterDoctorPage() {
  const { registerDoctor, registerWithNeonAuth } = useAuth();
  return (
    <RegisterForm
      title="Create Doctor Account"
      subtitle="Set up your independent medical practice and initial clinic chamber."
      submitLabel="Register as Doctor"
      alternateLinkTo="/register/patient"
      alternateLinkLabel="Register as Patient"
      includeDoctorFields
      onRegister={registerDoctor}
      onNeonRegister={(values) => registerWithNeonAuth({ ...values, role: "DOCTOR" })}
      redirectTo="/doctor/dashboard"
    />
  );
}
