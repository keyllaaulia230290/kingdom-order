import { createClient } from "@supabase/supabase-js";

type NotificationInput = {
  orderId: string;
  eventKey: string;
  recipient: string;
  message: string;
};

function database() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key)
    throw new Error("Konfigurasi Supabase server belum lengkap.");
  return createClient(url, key, { auth: { persistSession: false } });
}

function normalizePhone(value: string) {
  const digits = value.replace(/[^0-9]/g, "");
  return digits.startsWith("0") ? `62${digits.slice(1)}` : digits;
}

/** Queue a WhatsApp message. A separate worker delivers it through the AJRAGAMING Baileys worker. */
export async function queueWhatsAppNotification(input: NotificationInput) {
  const recipient = normalizePhone(input.recipient);
  if (!/^62\d{8,13}$/.test(recipient)) {
    throw new Error("Nomor penerima WhatsApp tidak valid.");
  }

  const { error } = await database()
    .from("whatsapp_notification_outbox")
    .upsert(
      {
        order_id: input.orderId,
        event_key: input.eventKey,
        recipient,
        message: input.message,
        status: "pending",
        last_error: null,
      },
      { onConflict: "order_id,event_key", ignoreDuplicates: true },
    );

  if (error) throw error;
  return { queued: true, sent: false };
}
