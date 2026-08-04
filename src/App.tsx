import { useState } from "react";
import { ThemeProvider } from "./shared/theme/ThemeProvider";
import { ToastProvider } from "./shared/components/ui/Toast";
import { AuthProvider, useAuth } from "./shared/hooks/useAuth";
import { ErrorBoundary } from "./shared/components/ErrorBoundary";
import { Navbar } from "./layout/Navbar";
import { Footer } from "./layout/Footer";
import { HomePage } from "./pages/HomePage";
import { AuthModal } from "./features/auth/AuthModal";
import { CarDetailsModal } from "./features/cars/components/CarDetailsModal";
import { FleetDashboard } from "./features/fleet/FleetDashboard";
import { BookingsPage } from "./features/booking/BookingsPage";
import { EarningsPage } from "./features/payments/EarningsPage";
import { AdminDashboard } from "./features/admin/AdminDashboard";
import type { Car } from "./types";

type View = "home" | "dashboard";

function AppShell() {
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [view, setView] = useState<View>("home");
  const [selectedCar, setSelectedCar] = useState<Car | null>(null);
  const { user } = useAuth();

  function openDashboard() {
    if (!user) {
      setAuthModalOpen(true);
      return;
    }
    setView("dashboard");
  }

  return (
    <div className="flex min-h-screen flex-col" style={{ background: "var(--surface-sunken)" }}>
      <Navbar
        onOpenAuth={() => setAuthModalOpen(true)}
        onOpenDashboard={() => (view === "dashboard" ? setView("home") : openDashboard())}
      />
      <main className="flex-1">
        {view === "dashboard" && user ? (
          <Dashboard role={user.role} />
        ) : (
          <HomePage onSelectCar={setSelectedCar} />
        )}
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

/**
 * Picks the dashboard for the signed-in role.
 *
 * The role comes from the access token the server issued, not from anything
 * the client chose, and every one of these screens is backed by an endpoint
 * that re-checks the role anyway — this switch decides what to render, never
 * what is permitted.
 */
function Dashboard({ role }: { role: string }) {
  if (role === "admin" || role === "superadmin") return <AdminDashboard />;

  if (role === "agency") {
    return (
      <div className="flex flex-col gap-8 py-6">
        <FleetDashboard />
        <EarningsPage />
      </div>
    );
  }

  return <BookingsPage />;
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
