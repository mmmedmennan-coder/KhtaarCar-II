export type Role = 'renter' | 'agency' | 'admin' | 'superadmin';

/** Review lifecycle of an account, driven by the admin back office. */
export type AccountStatus = 'pending' | 'verified' | 'rejected' | 'suspended';

export type DocumentStatus = 'unuploaded' | 'pending' | 'verified' | 'rejected';

export interface UserDocuments {
  cinFront?: string;
  cinBack?: string;
  licenseFront?: string;
  licenseBack?: string;
  status: DocumentStatus;
  /** Populated only when `status` is `rejected`; shown back to the user. */
  rejectionReason?: string;
}

export interface User {
  id: string;
  email: string;
  name: string;
  phone: string;
  role: Role;
  agencyId?: string;
  agencyName?: string;
  verified: boolean;
  status: AccountStatus;
  emailVerified: boolean;
  phoneVerified: boolean;
  createdAt: string;
  documents: UserDocuments;
}

export interface AgencyDocuments {
  registreCommerce?: string;
  taxId?: string;
  rcDocUrl?: string;
  taxDocUrl?: string;
  insuranceDocUrl?: string;
  status: DocumentStatus;
  rejectionReason?: string;
}

export interface Agency {
  id: string;
  name: string;
  phone: string;
  city: string;
  verified: boolean;
  status: AccountStatus;
  rating: number;
  totalReviews: number;
  logoUrl?: string;
  description?: string;
  documents?: AgencyDocuments;
}

export type CarMode = 'RENT' | 'SELL' | 'BOTH';

export interface Car {
  id: string;
  make: string;
  model: string;
  year: number;
  category: 'SUV' | 'Luxury' | 'Sedan' | 'Economy' | 'Electric';
  transmission: 'Automatic' | 'Manual';
  fuel: 'Diesel' | 'Gasoline' | 'Electric' | 'Hybrid';
  seats: number;
  city: string;
  agencyId: string;
  agencyName: string;
  basePrice: number; // base price in MAD/day or total price if SELL
  minPrice: number;  // lowest acceptable price/day for direct negotiation
  imageUrl: string;
  images?: string[];
  features: string[];
  rating: number;
  reviewsCount: number;
  mode: CarMode; // RENT, SELL, BOTH Modes
  blockedDates?: string[];
}

export type BookingStatus = 
  | 'pending'                  // PENDING
  | 'paid_reserved'            // PAID_RESERVED
  | 'approved'                 // APPROVED
  | 'rejected'                 // REJECTED
  | 'vehicle_picked_up'        // VEHICLE_PICKED_UP
  | 'payout_released'          // PAYOUT_RELEASED
  | 'completed'                // COMPLETED
  | 'cancelled';               // CANCELLED

export interface Booking {
  id: string;
  carId: string;
  carModel: string;
  carImage: string;
  renterId: string;
  renterName: string;
  agencyId: string;
  agencyName: string;
  startDate: string;
  endDate: string;
  pricePerDay: number;
  totalPrice: number;
  // Enhanced pricing breakdown
  breakdown?: {
    days: number;
    baseSubtotal: number;
    weekendSurchargeTotal: number;
    deliveryFee: number;
    longTermDiscount: number;
    taxes: number;
  };
  status: BookingStatus;
  paymentMethod: 'cash' | 'card' | 'bank_transfer';
  paymentStatus: 'unpaid' | 'paid' | 'held_escrow' | 'payout_released' | 'refunded';
  escrowReleaseTime?: string; // Scheduled 24h timer post-pickup
  negotiationId?: string;
}

export interface Negotiation {
  id: string;
  carId: string;
  renterId: string;
  renterName: string;
  initialPrice: number; // standard daily rate
  offeredPrice: number; // renter counter price
  currentOfferBy: 'renter' | 'agency';
  status: 'open' | 'accepted' | 'declined' | 'converted';
  history: {
    price: number;
    offeredBy: 'renter' | 'agency';
    timestamp: string;
    message?: string;
  }[];
}

export interface Message {
  id: string;
  negotiationId: string;
  senderId: string;
  senderName: string;
  text: string;
  timestamp: string;
  isSystem?: boolean;
}

export interface Review {
  id: string;
  carId: string;
  renterName: string;
  rating: number;
  text: string;
  date: string;
  reply?: string;
}

export interface Notification {
  id: string;
  title: string;
  message: string;
  timestamp: string;
  read: boolean;
  type: 'booking' | 'negotiation' | 'auth' | 'document';
}

export interface MediaFeedPost {
  id: string;
  agencyId: string;
  agencyName: string;
  agencyLogo?: string;
  imageUrl: string;
  title: string;
  likes: number;
  views: number;
  carId?: string;
  hasLiked?: boolean;
  comments: {
    user: string;
    text: string;
    timestamp: string;
  }[];
}
