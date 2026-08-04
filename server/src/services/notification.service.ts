import type {
  Notification,
  NotificationChannel,
  NotificationPreference,
  NotificationType,
  Prisma,
} from "@prisma/client";
import { prisma } from "../lib/prisma";
import { getNotifier } from "../lib/notifier";
import { ForbiddenError, NotFoundError } from "../lib/errors";

/**
 * Notification fan-out.
 *
 * One call from a feature module produces an in-app record plus whatever
 * external deliveries the user's preferences allow. Feature code never talks
 * to the e-mail or SMS transport directly — that is what keeps "the user
 * turned this off" enforceable in a single place.
 */

export interface NotifyInput {
  userId: string;
  title: string;
  message: string;
  type: NotificationType;
  /** Where tapping the notification should land, e.g. `/bookings/abc`. */
  link?: string;
}

/**
 * Platform defaults, used when a user has no explicit preference row.
 *
 * Money and account-security events default to every channel because missing
 * one has real consequences; chatter defaults to in-app only so the platform
 * does not become a source of e-mail noise.
 */
const DEFAULTS: Record<NotificationType, Pick<NotificationPreference, "inApp" | "email" | "sms" | "push">> = {
  booking: { inApp: true, email: true, sms: false, push: true },
  payment: { inApp: true, email: true, sms: true, push: true },
  negotiation: { inApp: true, email: false, sms: false, push: true },
  message: { inApp: true, email: false, sms: false, push: true },
  review: { inApp: true, email: false, sms: false, push: false },
  document: { inApp: true, email: true, sms: false, push: true },
  account: { inApp: true, email: true, sms: true, push: true },
  system: { inApp: true, email: false, sms: false, push: false },
};

export function defaultsFor(type: NotificationType) {
  return DEFAULTS[type];
}

/**
 * Resolves the channels a notification should go out on.
 *
 * In-app is always kept: it is the record of what happened, and a user who
 * has muted e-mail still needs to be able to find out why their booking was
 * refused when they next open the app.
 */
export function resolveChannels(
  type: NotificationType,
  preference: Pick<NotificationPreference, "inApp" | "email" | "sms" | "push"> | null
): NotificationChannel[] {
  const effective = preference ?? DEFAULTS[type];
  const channels: NotificationChannel[] = ["in_app"];
  if (effective.email) channels.push("email");
  if (effective.sms) channels.push("sms");
  if (effective.push) channels.push("push");
  return channels;
}

export function toNotificationDto(notification: Notification) {
  return {
    id: notification.id,
    title: notification.title,
    message: notification.message,
    type: notification.type,
    read: notification.read,
    readAt: notification.readAt?.toISOString(),
    link: notification.link ?? undefined,
    channels: notification.channels,
    createdAt: notification.createdAt.toISOString(),
  };
}

export type NotificationDto = ReturnType<typeof toNotificationDto>;

export const notificationService = {
  /** Creates one notification and dispatches it on the allowed channels. */
  async notify(input: NotifyInput): Promise<NotificationDto> {
    const [user, preference] = await Promise.all([
      prisma.user.findUnique({
        where: { id: input.userId },
        select: { email: true, phone: true, name: true },
      }),
      prisma.notificationPreference.findUnique({
        where: { userId_type: { userId: input.userId, type: input.type } },
      }),
    ]);
    if (!user) throw new NotFoundError("Utilisateur introuvable.");

    const channels = resolveChannels(input.type, preference);

    const notification = await prisma.notification.create({
      data: {
        userId: input.userId,
        title: input.title,
        message: input.message,
        type: input.type,
        link: input.link ?? null,
        channels,
      },
    });

    // External delivery is best-effort: a bounced e-mail must never fail the
    // booking that triggered it. The in-app record is already durable.
    await this.dispatch(channels, {
      to: user.email,
      phone: user.phone,
      title: input.title,
      message: input.message,
    });

    return toNotificationDto(notification);
  },

  async dispatch(
    channels: NotificationChannel[],
    payload: { to: string; phone: string; title: string; message: string }
  ): Promise<void> {
    const notifier = getNotifier();
    try {
      if (channels.includes("email")) {
        await notifier.sendEmail({ to: payload.to, subject: payload.title, body: payload.message });
      }
      if (channels.includes("sms")) {
        await notifier.sendSms({ to: payload.phone, body: `${payload.title} — ${payload.message}` });
      }
      // Push is delivered through the registered device tokens by the same
      // transport seam; the concrete provider is wired in at the app shell.
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error("[notifications] external delivery failed:", err);
    }
  },

  /**
   * Backwards-compatible helper used across the feature modules.
   * Keeps the older `(userId, title, message, type)` shape working.
   */
  async notifyUser(
    userId: string,
    title: string,
    message: string,
    type: string,
    link?: string
  ): Promise<void> {
    await this.notify({
      userId,
      title,
      message,
      type: coerceType(type),
      ...(link ? { link } : {}),
    });
  },

  /** Notifies every user account attached to an agency (owner + staff). */
  async notifyAgency(
    agencyId: string,
    title: string,
    message: string,
    type: string,
    link?: string
  ): Promise<void> {
    const staff = await prisma.user.findMany({ where: { agencyId }, select: { id: true } });
    for (const member of staff) {
      await this.notify({
        userId: member.id,
        title,
        message,
        type: coerceType(type),
        ...(link ? { link } : {}),
      });
    }
  },

  /* ------------------------------------------------------------ read side */

  async list(
    userId: string,
    filters: { type?: NotificationType; unreadOnly?: boolean; page: number; pageSize: number }
  ) {
    const where: Prisma.NotificationWhereInput = {
      userId,
      ...(filters.type ? { type: filters.type } : {}),
      ...(filters.unreadOnly ? { read: false } : {}),
    };

    const [items, total, unread] = await Promise.all([
      prisma.notification.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (filters.page - 1) * filters.pageSize,
        take: filters.pageSize,
      }),
      prisma.notification.count({ where }),
      prisma.notification.count({ where: { userId, read: false } }),
    ]);

    return {
      items: items.map(toNotificationDto),
      page: filters.page,
      pageSize: filters.pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / filters.pageSize)),
      unread,
    };
  },

  async unreadCount(userId: string): Promise<number> {
    return prisma.notification.count({ where: { userId, read: false } });
  },

  async markRead(id: string, userId: string): Promise<NotificationDto> {
    const notification = await prisma.notification.findUnique({ where: { id } });
    if (!notification) throw new NotFoundError("Notification introuvable.");
    if (notification.userId !== userId) {
      // 404 rather than 403: someone else's notification is not theirs to know about.
      throw new NotFoundError("Notification introuvable.");
    }
    if (notification.read) return toNotificationDto(notification);

    return toNotificationDto(
      await prisma.notification.update({
        where: { id },
        data: { read: true, readAt: new Date() },
      })
    );
  },

  async markAllRead(userId: string): Promise<number> {
    const { count } = await prisma.notification.updateMany({
      where: { userId, read: false },
      data: { read: true, readAt: new Date() },
    });
    return count;
  },

  async remove(id: string, userId: string): Promise<void> {
    const notification = await prisma.notification.findUnique({ where: { id } });
    if (!notification || notification.userId !== userId) {
      throw new NotFoundError("Notification introuvable.");
    }
    await prisma.notification.delete({ where: { id } });
  },

  /* ---------------------------------------------------------- preferences */

  /** Every type, with the user's override applied over the platform default. */
  async preferences(userId: string) {
    const rows = await prisma.notificationPreference.findMany({ where: { userId } });
    const byType = new Map(rows.map((r) => [r.type, r]));

    return (Object.keys(DEFAULTS) as NotificationType[]).map((type) => {
      const row = byType.get(type);
      return {
        type,
        inApp: row?.inApp ?? DEFAULTS[type].inApp,
        email: row?.email ?? DEFAULTS[type].email,
        sms: row?.sms ?? DEFAULTS[type].sms,
        push: row?.push ?? DEFAULTS[type].push,
        isDefault: row === undefined,
      };
    });
  },

  async updatePreference(
    userId: string,
    type: NotificationType,
    patch: { inApp?: boolean; email?: boolean; sms?: boolean; push?: boolean }
  ) {
    const base = DEFAULTS[type];
    const row = await prisma.notificationPreference.upsert({
      where: { userId_type: { userId, type } },
      create: {
        userId,
        type,
        inApp: patch.inApp ?? base.inApp,
        email: patch.email ?? base.email,
        sms: patch.sms ?? base.sms,
        push: patch.push ?? base.push,
      },
      update: {
        ...(patch.inApp !== undefined ? { inApp: patch.inApp } : {}),
        ...(patch.email !== undefined ? { email: patch.email } : {}),
        ...(patch.sms !== undefined ? { sms: patch.sms } : {}),
        ...(patch.push !== undefined ? { push: patch.push } : {}),
      },
    });

    return { type: row.type, inApp: row.inApp, email: row.email, sms: row.sms, push: row.push };
  },

  /* --------------------------------------------------------- push tokens */

  async registerPushToken(userId: string, token: string, platform: string) {
    // Upsert on the token, not the user: reinstalling on the same device
    // should move that token to whoever is now signed in, not duplicate it.
    const row = await prisma.pushToken.upsert({
      where: { token },
      create: { userId, token, platform },
      update: { userId, platform, lastSeenAt: new Date() },
    });
    return { id: row.id, platform: row.platform };
  },

  async removePushToken(userId: string, token: string): Promise<void> {
    const existing = await prisma.pushToken.findUnique({ where: { token } });
    if (!existing || existing.userId !== userId) {
      throw new ForbiddenError("Ce jeton n'appartient pas à votre compte.");
    }
    await prisma.pushToken.delete({ where: { token } });
  },
};

/** Maps the loose type strings older call sites pass onto the enum. */
function coerceType(value: string): NotificationType {
  return (Object.keys(DEFAULTS) as NotificationType[]).includes(value as NotificationType)
    ? (value as NotificationType)
    : "system";
}
