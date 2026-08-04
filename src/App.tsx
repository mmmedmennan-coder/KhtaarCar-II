import { useState } from "react";
import { ThemeProvider } from "./shared/theme/ThemeProvider";
import { ToastProvider, useToast } from "./shared/components/ui/Toast";
import { AuthProvider, useAuth } from "./shared/hooks/useAuth";
import { ErrorBoundary } from "./shared/components/ErrorBoundary";
import { Navbar } from "./layout/Navbar";
import { Footer } from "./layout/Footer";
import { HomePage } from "./pages/HomePage";
import { AuthModal } from "./features/auth/AuthModal";
import { CarDetailsModal } from "./features/cars/components/CarDetailsModal";
import type { Car } from "./types";

function AppShell() {
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [selectedCar, setSelectedCar] = useState<Car | null>(null);
  const { user } = useAuth();
  const { toast } = useToast();

  function openDashboard() {
    // Role-specific dashboards (Renter/Agency/SuperAdmin) are the next
    // module: they need a full redesign pass + rewiring to the new JWT
    // auth, same as this browse flow just got. See README "Roadmap".
    toast({
      title: `Tableau de bord ${user?.role ?? ""}`,
      description: "Le tableau de bord redesigné arrive dans le prochain module.",
      variant: "info",
    });
  }

  return (
    <div className="flex min-h-screen flex-col" style={{ background: "var(--surface-sunken)" }}>
      <Navbar onOpenAuth={() => setAuthModalOpen(true)} onOpenDashboard={openDashboard} />
      <main className="flex-1">
        <HomePage onSelectCar={setSelectedCar} />
      </main>
      <Footer />

      <AuthModal open={authModalOpen} onClose={() => setAuthModalOpen(false)} />
      <CarDetailsModal
        car={selectedCar}
        onClose={() => setSelectedCar(null)}
        onRequestAuth={() => {
          setSelectedCar(null);
          setAuthModalOpen(true);
        }}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <ToastProvider>
          <AuthProvider>
            <AppShell />
          </AuthProvider>
        </ToastProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
