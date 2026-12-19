import { MapPinIcon, SparklesIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { DeleteAccountDialog } from "@/components/account/delete-account-dialog";
import { NoOrders, OrderList } from "@/components/account/order-list";
import { ProfileForm } from "@/components/account/profile-form";
import { requireUser } from "@/lib/auth/session";
import { getProfile, orderPreviews } from "@/server/account";
import { lastAddressFor } from "@/server/orders";

export const metadata: Metadata = { title: "Миний бүртгэл", robots: { index: false } };

function Card({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <section className="space-y-4 rounded-2xl border bg-card p-5 sm:p-6">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-xl">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export default async function AccountPage() {
  const user = await requireUser("/account");
  const [profile, orders, address] = await Promise.all([getProfile(user.id), orderPreviews(user.id, 2), lastAddressFor(user.id)]);
  const name = profile?.name ?? user.name;
  const email = profile?.email || user.email;

  return (
    <main className="space-y-8">
      <div className="space-y-1">
        <h1 className="text-4xl italic">Сайн байна уу{name ? `, ${name.split(/\s+/)[0]}` : ""}</h1>
        <p className="text-sm text-muted-foreground">Захиалга, хаяг, бүртгэлийн мэдээллээ эндээс удирдана.</p>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Card title="Профайл">
          <ProfileForm name={name} email={email} />
        </Card>
        <Card title="Сүүлийн хүргэлтийн хаяг">
          {address ? (
            <address className="flex gap-3 text-sm not-italic" data-testid="last-address">
              <MapPinIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" strokeWidth={1.75} />
              <span className="space-y-0.5">
                <span className="block font-medium">
                  {address.name} · {address.phone}
                </span>
                <span className="block text-muted-foreground">
                  {[address.province, address.district, address.khoroo].filter(Boolean).join(", ")}
                </span>
                <span className="block text-muted-foreground">{address.detail}</span>
              </span>
            </address>
          ) : (
            <p className="text-sm text-muted-foreground">Анхны захиалгын дараа хаяг энд харагдаж, дараагийн захиалгад автоматаар бөглөгдөнө.</p>
          )}
        </Card>
      </div>

      <section className="space-y-4">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-2xl">Сүүлийн захиалгууд</h2>
          {orders.length > 0 && (
            <Link href="/account/orders" className="text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
              Бүгдийг харах
            </Link>
          )}
        </div>
        {orders.length ? <OrderList orders={orders} /> : <NoOrders />}
      </section>

      {/* Chats are never stored (prompt §12), so this block only explains that and opens the stylist. */}
      <Card
        title="AI стилисттэй хийсэн яриа"
        action={
          <Link href="/account?stylist=1" scroll={false} className="text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
            Ярилцах
          </Link>
        }
      >
        <div className="flex items-center gap-3 text-sm text-muted-foreground" data-testid="ai-history-empty">
          <SparklesIcon className="size-5 shrink-0 text-caramel" strokeWidth={1.5} />
          <p>Яриа хадгалагддаггүй тул энд түүх харагдахгүй. Стилистээс бараа сонгох, хослуулах зөвлөгөө авч, захиалгынхаа төлөвийг асууж болно.</p>
        </div>
      </Card>

      <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-destructive/20 p-5 sm:p-6">
        <div className="space-y-1">
          <h2 className="text-lg">Бүртгэл устгах</h2>
          <p className="max-w-lg text-sm text-muted-foreground">Нэвтрэх эрх, сагс, хадгалсан бараа, сэтгэгдлүүд бүрмөсөн устна.</p>
        </div>
        <DeleteAccountDialog email={email} />
      </section>
    </main>
  );
}
