import type { Metadata } from "next";
import { NoOrders, OrderList } from "@/components/account/order-list";
import { requireUser } from "@/lib/auth/session";
import { orderPreviews } from "@/server/account";

export const metadata: Metadata = { title: "Захиалгууд", robots: { index: false } };

export default async function OrdersPage() {
  const user = await requireUser("/account/orders");
  const orders = await orderPreviews(user.id, 100);
  return (
    <main className="space-y-6">
      <h1 className="text-4xl italic">Захиалгууд</h1>
      {orders.length ? <OrderList orders={orders} /> : <NoOrders />}
    </main>
  );
}
