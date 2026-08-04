export function Footer() {
  return (
    <footer className="mt-16 border-t" style={{ borderColor: "var(--border-subtle)" }}>
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="grid grid-cols-2 gap-8 sm:grid-cols-4">
          <div className="col-span-2 sm:col-span-1">
            <span className="font-display text-lg font-bold" style={{ color: "var(--text-primary)" }}>
              Khtaar<span style={{ color: "var(--accent)" }}>Car</span>
            </span>
            <p className="mt-2 text-sm" style={{ color: "var(--text-tertiary)" }}>
              La plateforme marocaine de location et négociation directe de véhicules.
            </p>
          </div>
          <div>
            <p className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Plateforme</p>
            <ul className="mt-3 space-y-2 text-sm" style={{ color: "var(--text-tertiary)" }}>
              <li>Véhicules</li>
              <li>Comment ça marche</li>
              <li>Devenir partenaire</li>
            </ul>
          </div>
          <div>
            <p className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Support</p>
            <ul className="mt-3 space-y-2 text-sm" style={{ color: "var(--text-tertiary)" }}>
              <li>Centre d'aide</li>
              <li>Contact</li>
              <li>Sécurité</li>
            </ul>
          </div>
          <div>
            <p className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Légal</p>
            <ul className="mt-3 space-y-2 text-sm" style={{ color: "var(--text-tertiary)" }}>
              <li>Conditions d'utilisation</li>
              <li>Confidentialité</li>
            </ul>
          </div>
        </div>
        <div className="mt-8 border-t pt-6 text-xs" style={{ borderColor: "var(--border-subtle)", color: "var(--text-tertiary)" }}>
          © {new Date().getFullYear()} KhtaarCar Maroc. Tous droits réservés.
        </div>
      </div>
    </footer>
  );
}
