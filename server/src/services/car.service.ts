import { carRepository } from "../repositories/car.repository";
import { NotFoundError, ForbiddenError } from "../lib/errors";
import type { CarQuery, CreateCarInput } from "../domain/schemas/car.schema";
import type { AuthenticatedRequest } from "../middleware/auth";

/** Flattens agency.name onto the car payload for backward-compatible responses. */
function toDto<T extends { agency: { name: string } }>(car: T) {
  const { agency, ...rest } = car;
  return { ...rest, agencyName: agency.name };
}

export const carService = {
  async list(query: CarQuery) {
    const cars = await carRepository.findMany(query);
    return cars.map(toDto);
  },

  async getById(id: string) {
    const car = await carRepository.findById(id);
    if (!car) throw new NotFoundError("Véhicule non trouvé.");
    return toDto(car);
  },

  async create(input: CreateCarInput, requester: NonNullable<AuthenticatedRequest["user"]>) {
    if (requester.role !== "agency" && requester.role !== "admin" && requester.role !== "superadmin") {
      throw new ForbiddenError("Seules les agences peuvent publier des véhicules.");
    }
    if (requester.role === "agency" && !requester.agencyId) {
      throw new ForbiddenError("Votre compte n'est rattaché à aucune agence.");
    }

    const car = await carRepository.create({
      make: input.make,
      model: input.model,
      year: input.year,
      category: input.category,
      transmission: input.transmission,
      fuel: input.fuel,
      seats: input.seats,
      city: input.city,
      basePrice: input.basePrice,
      minPrice: input.minPrice,
      imageUrl: input.imageUrl,
      images: input.images,
      features: input.features,
      mode: input.mode,
      agency: { connect: { id: requester.agencyId! } },
    });

    return toDto(car);
  },

  async remove(id: string, requester: NonNullable<AuthenticatedRequest["user"]>) {
    const car = await carRepository.findById(id);
    if (!car) throw new NotFoundError("Véhicule non trouvé.");

    const isOwner = requester.role === "agency" && requester.agencyId === car.agencyId;
    const isPrivileged = requester.role === "admin" || requester.role === "superadmin";
    if (!isOwner && !isPrivileged) {
      throw new ForbiddenError("Vous ne pouvez supprimer que vos propres véhicules.");
    }

    await carRepository.delete(id);
  },
};
