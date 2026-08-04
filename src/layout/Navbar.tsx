import { useState } from "react";
import { Menu, X, Sun, Moon, User as UserIcon, LogOut, LayoutDashboard } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { Button } from "../shared/components/ui/Button";
import { useTheme } from "../shared/theme/ThemeProvider";
import { useAuth } from "../shared/hooks/useAuth";

interface NavbarProps {
  onOpenAuth: () => void;
  onOpenDashboard: () => void;
}

export function Navbar({ onOpenAuth, onOpenDashboard }: NavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { theme, toggleTheme } = useTheme();
  const { user, logout } = useAuth();

  return (
    <header
      className="sticky top-0 z-40 border-b backdrop-blur-md"
      style={{ background: "color-mix(in srgb, var(--surface-base) 85%, transparent)", borderColor: "var(--border-subtle)" }}
    >
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <a href="/" className="flex items-center gap-2">
          <span className="font-display text-xl font-bold" style={{ color: "var(--text-primary)" }}>
            Khtaar<span style={{ color: "var(--accent)" }}>Car</span>
          </span>
        </a>

        <nav className="hidden items-center gap-6 md:flex">
          <a href="#browse" className="text-sm font-medium hover:text-[var(--accent)]" style={{ color: "var(--text-secondary)" }}>
            Véhicules
          </a>
          <a href="#how-it-works" className="text-sm font-medium hover:text-[var(--accent)]" style={{ color: "var(--text-secondary)" }}>
            Comment ça marche
          </a>
        </nav>

        <div className="hidden items-center gap-2 md:flex">
          <Button variant="ghost" size="icon" onClick={toggleTheme} aria-label="Changer de thème">
            {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
          </Button>

          {user ? (
            <>
              <Button variant="outline" size="sm" onClick={onOpenDashboard}>
                <LayoutDashboard size={16} />
                Tableau de bord
              </Button>
              <Button variant="ghost" size="sm" onClick={() => logout()}>
                <LogOut size={16} />
              </Button>
            </>
          ) : (
            <Button size="sm" onClick={onOpenAuth}>
              <UserIcon size={16} />
              Connexion
            </Button>
          )}
        </div>

        <button
          className="rounded-lg p-2 md:hidden"
          onClick={() => setMobileOpen((v) => !v)}
          aria-label={mobileOpen ? "Fermer le menu" : "Ouvrir le menu"}
          aria-expanded={mobileOpen}
        >
          {mobileOpen ? <X size={22} /> : <Menu size={22} />}
        </button>
      </div>

      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden border-t md:hidden"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <div className="flex flex-col gap-1 px-4 py-3">
              <a href="#browse" className="rounded-lg px-3 py-2 text-sm font-medium hover:bg-[var(--surface-hover)]" onClick={() => setMobileOpen(false)}>
                Véhicules
              </a>
              <a href="#how-it-works" className="rounded-lg px-3 py-2 text-sm font-medium hover:bg-[var(--surface-hover)]" onClick={() => setMobileOpen(false)}>
                Comment ça marche
              </a>
              <button
                className="flex items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-medium hover:bg-[var(--surface-hover)]"
                onClick={toggleTheme}
              >
                {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
                Mode {theme === "dark" ? "clair" : "sombre"}
              </button>
              {user ? (
                <>
                  <button
                    className="flex items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-medium hover:bg-[var(--surface-hover)]"
                    onClick={() => {
                      setMobileOpen(false);
                      onOpenDashboard();
                    }}
                  >
                    <LayoutDashboard size={16} /> Tableau de bord
                  </button>
                  <button
                    className="flex items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-medium text-red-500 hover:bg-[var(--surface-hover)]"
                    onClick={() => {
                      setMobileOpen(false);
                      logout();
                    }}
                  >
                    <LogOut size={16} /> Déconnexion
                  </button>
                </>
              ) : (
                <Button
                  size="sm"
                  className="mt-1"
                  onClick={() => {
                    setMobileOpen(false);
                    onOpenAuth();
                  }}
                >
                  <UserIcon size={16} /> Connexion
                </Button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
