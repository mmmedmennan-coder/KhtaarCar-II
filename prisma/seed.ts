/**
 * Seeds the four demo accounts that used to live in server.ts's in-memory
 * `db`. Run with: npm run db:seed
 *
 * Demo password for every seeded account: "Demo1234!"
 * (Meets the register schema's complexity rule; change before real use.)
 */
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcrypt";

const prisma = new PrismaClient();
const DEMO_PASSWORD = "Demo1234!";

async function main() {
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 12);

  const agency1 = await prisma.agency.upsert({
    where: { id: "agency_1" },
    update: {},
    create: {
      id: "agency_1",
      name: "Atlas Drive Maroc",
      phone: "+212 522-458921",
      city: "Casablanca",
      verified: true,
      rating: 4.8,
      totalReviews: 32,
      logoUrl:
        "https://images.unsplash.com/photo-1560179707-f14e90ef3623?auto=format&fit=crop&q=80&w=200",
    },
  });

  const agency2 = await prisma.agency.upsert({
    where: { id: "agency_2" },
    update: {},
    create: {
      id: "agency_2",
      name: "Bahja Rent Marrakech",
      phone: "+212 524-331290",
      city: "Marrakech",
      verified: true,
      rating: 4.9,
      totalReviews: 18,
      logoUrl:
        "https://images.unsplash.com/photo-1516880711640-ef7db81be3e1?auto=format&fit=crop&q=80&w=200",
    },
  });

  const demoUsers = [
    { id: "usr_superadmin", email: "superadmin@khtaarcar.ma", name: "Tayeb Benjelloun", phone: "+212 661-888999", role: "superadmin" as const, agencyId: undefined },
    { id: "usr_admin", email: "admin@khtaarcar.ma", name: "Yassine Filali", phone: "+212 662-777666", role: "admin" as const, agencyId: undefined },
    { id: "usr_renter", email: "renter@khtaarcar.ma", name: "Med Amine", phone: "+212 612-345678", role: "renter" as const, agencyId: undefined },
    { id: "usr_agency", email: "agency@khtaarcar.ma", name: "Khalid Mansouri", phone: "+212 698-765432", role: "agency" as const, agencyId: agency1.id },
  ];

  for (const u of demoUsers) {
    await prisma.user.upsert({
      where: { id: u.id },
      update: {},
      create: {
        id: u.id,
        email: u.email,
        passwordHash,
        name: u.name,
        phone: u.phone,
        role: u.role,
        agencyId: u.agencyId,
        verified: true,
        docStatus: "verified",
      },
    });
  }

  console.log(`✅ Seeded ${demoUsers.length} users and 2 agencies.`);
  console.log(`   Demo password for all accounts: ${DEMO_PASSWORD}`);
  console.log(`   (Cars/bookings/negotiations are migrated in the next module.)`);

  void agency2;
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
