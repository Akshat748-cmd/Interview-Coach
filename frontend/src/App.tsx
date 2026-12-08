import { MotionConfig } from "framer-motion";
import { BrowserRouter } from "react-router-dom";
import { AppRoutes } from "./app/routes";
import { AuroraBackground } from "./components/AuroraBackground";
import { AuthProvider } from "./features/auth/AuthContext";

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <BrowserRouter>
        <AuthProvider>
          <AuroraBackground />
          <AppRoutes />
        </AuthProvider>
      </BrowserRouter>
    </MotionConfig>
  );
}
