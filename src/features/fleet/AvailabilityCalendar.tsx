import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Modal } from "../../shared/components/ui/Modal";
import { Button } from "../../shared/components/ui/Button";
import { useToast } from "../../shared/components/ui/Toast";
import { carsApi, type OwnedCar } from "../../shared/api/cars";
import { cn } from "../../shared/lib/cn";
import { toIsoDay } from "../../../shared/format";

const WEEKDAY_LABELS = ["L", "M", "M", "J", "V", "S", "D"];

/**
 * Builds the grid for one month: leading blanks so the 1st lands under the
 * right weekday, then every day of the month. Monday-first, as in Morocco.
 */
export function buildMonthGrid(year: number, month: number): Array<string | null> {
  const first = new Date(Date.UTC(year, month, 1));
  // getUTCDay is Sunday-based; shift so Monday is column 0.
  const leading = (first.getUTCDay() + 6) % 7;
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();

  const cells: Array<string | null> = Array.from({ length: leading }, () => null);
  for (let day = 1; day <= daysInMonth; day++) {
    cells.push(toIsoDay(new Date(Date.UTC(year, month, day))));
  }
  return cells;
}

/**
 * Computes the block/unblock diff between the saved state and what the user
 * clicked. Sending a diff rather than the whole set means two agents editing
 * different months cannot clobber each other's changes.
 */
export function diffSelection(
  saved: readonly string[],
  selected: ReadonlySet<string>
): { block: string[]; unblock: string[] } {
  const savedSet = new Set(saved);
  const block = [...selected].filter((day) => !savedSet.has(day)).sort();
  const unblock = saved.filter((day) => !selected.has(day)).sort();
  return { block, unblock };
}

export function AvailabilityCalendar({
  car,
  onClose,
  onSaved,
}: {
  car: OwnedCar | null;
  onClose: () => void;
  onSaved: (car: OwnedCar) => void;
}) {
  const { toast } = useToast();
  const today = useMemo(() => new Date(), []);
  const [cursor, setCursor] = useState({ year: today.getUTCFullYear(), month: today.getUTCMonth() });
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [isSaving, setSaving] = useState(false);

  useEffect(() => {
    if (car) setSelected(new Set(car.blockedDates));
  }, [car]);

  const cells = useMemo(() => buildMonthGrid(cursor.year, cursor.month), [cursor]);
  const diff = useMemo(
    () => (car ? diffSelection(car.blockedDates, selected) : { block: [], unblock: [] }),
    [car, selected]
  );
  const hasChanges = diff.block.length > 0 || diff.unblock.length > 0;

  const todayIso = toIsoDay(today);
  const monthLabel = new Intl.DateTimeFormat("fr-MA", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(cursor.year, cursor.month, 1)));

  function toggle(day: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(day)) next.delete(day);
      else next.add(day);
      return next;
    });
  }

  function shiftMonth(delta: number) {
    setCursor(({ year, month }) => {
      const next = new Date(Date.UTC(year, month + delta, 1));
      return { year: next.getUTCFullYear(), month: next.getUTCMonth() };
    });
  }

  async function save() {
    if (!car || !hasChanges) return;
    setSaving(true);
    try {
      onSaved(await carsApi.updateAvailability(car.id, diff));
      toast({ title: "Calendrier mis à jour", variant: "success" });
      onClose();
    } catch (err) {
      toast({
        title: "Enregistrement impossible",
        description: err instanceof Error ? err.message : "Réessayez.",
        variant: "error",
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={car !== null}
      onClose={onClose}
      title={car ? `Disponibilité — ${car.make} ${car.model}` : "Disponibilité"}
      size="md"
    >
      <div className="flex flex-col gap-4 p-5">
        <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
          Cliquez sur un jour pour le rendre indisponible. Les jours grisés sont bloqués.
        </p>

        <div className="flex items-center justify-between">
          <Button size="icon" variant="ghost" onClick={() => shiftMonth(-1)} aria-label="Mois précédent">
            <ChevronLeft size={18} aria-hidden="true" />
          </Button>
          <span className="font-medium capitalize" style={{ color: "var(--text-primary)" }}>
            {monthLabel}
          </span>
          <Button size="icon" variant="ghost" onClick={() => shiftMonth(1)} aria-label="Mois suivant">
            <ChevronRight size={18} aria-hidden="true" />
          </Button>
        </div>

        <div className="grid grid-cols-7 gap-1 text-center text-xs" style={{ color: "var(--text-tertiary)" }}>
          {WEEKDAY_LABELS.map((label, i) => (
            <span key={i}>{label}</span>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1">
          {cells.map((day, i) =>
            day === null ? (
              <span key={`blank-${i}`} />
            ) : (
              <button
                key={day}
                type="button"
                onClick={() => toggle(day)}
                aria-pressed={selected.has(day)}
                aria-label={`${day}${selected.has(day) ? " (bloqué)" : ""}`}
                disabled={day < todayIso}
                className={cn(
                  "aspect-square rounded-lg text-sm transition-colors disabled:opacity-30",
                  selected.has(day)
                    ? "bg-[var(--accent)] text-[var(--accent-contrast)]"
                    : "bg-[var(--surface-hover)] text-[var(--text-primary)] hover:brightness-95"
                )}
              >
                {Number(day.slice(8))}
              </button>
            )
          )}
        </div>

        <footer className="flex items-center justify-between gap-2 border-t pt-4" style={{ borderColor: "var(--border-subtle)" }}>
          <p className="text-xs" style={{ color: "var(--text-tertiary)" }}>
            {hasChanges
              ? `${diff.block.length} à bloquer · ${diff.unblock.length} à libérer`
              : "Aucune modification"}
          </p>
          <div className="flex gap-2">
            <Button variant="outline" onClick={onClose}>
              Annuler
            </Button>
            <Button onClick={save} loading={isSaving} disabled={!hasChanges}>
              Enregistrer
            </Button>
          </div>
        </footer>
      </div>
    </Modal>
  );
}
