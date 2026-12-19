import "server-only";
import { sql } from "drizzle-orm";
import OpenAI from "openai";
import { db } from "@/db";
import { getEnv } from "@/lib/env";
import { ORDER_STATUS_LABEL } from "@/lib/order-status";
import type { ChatOrder } from "@/lib/stylist";
import type { ModelCall } from "./stylist-core";

/** The signed-in customer's 10 most recent orders, for the model's context and order cards. */
export async function stylistOrders(userId: string): Promise<ChatOrder[]> {
  const { rows } = await db().execute(sql`
    SELECT o.id, o.status, o.created_at, o.total_mnt, o.carrier, o.tracking_number,
           (SELECT coalesce(sum(qty), 0)::int FROM order_items WHERE order_id = o.id) AS item_count,
           (SELECT name FROM order_items WHERE order_id = o.id ORDER BY id LIMIT 1) AS first_name,
           (SELECT image_url FROM order_items WHERE order_id = o.id ORDER BY id LIMIT 1) AS first_image
    FROM orders o
    WHERE o.user_id = ${userId}
    ORDER BY o.created_at DESC
    LIMIT 10`);
  return (rows as {
    id: number;
    status: string;
    created_at: string | Date;
    total_mnt: number;
    carrier: string | null;
    tracking_number: string | null;
    item_count: number;
    first_name: string | null;
    first_image: string | null;
  }[]).map((r) => ({
    id: r.id,
    number: `ORD-${r.id}`,
    status: r.status,
    statusLabel: ORDER_STATUS_LABEL[r.status] ?? r.status,
    createdAt: new Date(r.created_at).toISOString(),
    totalMnt: Number(r.total_mnt),
    itemCount: r.item_count,
    firstItemName: r.first_name,
    firstItemImage: r.first_image,
    carrier: r.carrier,
    trackingNumber: r.tracking_number,
  }));
}

let openai: OpenAI | null = null;

/** Streaming Responses API call; one retry on transient errors, 45 s per attempt. */
export function openaiCall(): ModelCall {
  openai ??= new OpenAI({ apiKey: getEnv("OPENAI_API_KEY").OPENAI_API_KEY, maxRetries: 1, timeout: 45_000 });
  const client = openai;
  return (params, signal) => client.responses.create(params, { signal });
}
