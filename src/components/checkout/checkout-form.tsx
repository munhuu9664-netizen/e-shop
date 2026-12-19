"use client";

import Image from "next/image";
import { startTransition, useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ShippingAddress } from "@/db/schema";
import { VAT_ENABLED, type ShippingMethod } from "@/lib/constants";
import { formatMnt } from "@/lib/money";
import { allowedMethods, includedVat, PROVINCES, SHIPPING_LABELS, shippingCost, ULAANBAATAR, UB_DISTRICTS } from "@/lib/shipping";
import { cartSubtotal, type CartLine } from "@/lib/shop-types";
import { cn } from "@/lib/utils";
import { placeOrderAction, type CheckoutFormState } from "@/server/checkout-actions";

const selectCls =
  "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-invalid:border-destructive";

function Field({ id, label, error, children, hint }: { id: string; label: string; error?: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint && !error && <p className="text-xs text-muted-foreground">{hint}</p>}
      {error && (
        <p id={`${id}-error`} className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

export function CheckoutForm({ lines, email, lastAddress }: { lines: CartLine[]; email: string; lastAddress: ShippingAddress | null }) {
  const [state, action, pending] = useActionState<CheckoutFormState, FormData>(placeOrderAction, null);
  const f = state?.fields ?? {};
  const [province, setProvince] = useState(lastAddress?.province ?? ULAANBAATAR);
  const ubOnly = lines.some((l) => l.deliveryZone === "ulaanbaatar_only");
  const methods = allowedMethods(province, ubOnly);
  const [method, setMethod] = useState<ShippingMethod>(methods[0] ?? "standard");
  const effective: ShippingMethod | null = methods.includes(method) ? method : (methods[0] ?? null);
  const [ebarimtType, setEbarimtType] = useState<"consumer" | "business">("consumer");
  // Controlled: a <select>'s defaultValue is not re-applied when the form resets.
  const [ubDistrict, setUbDistrict] = useState(lastAddress?.province === ULAANBAATAR ? lastAddress.district : "");

  const subtotal = cartSubtotal(lines);
  const shipping = effective ? shippingCost(effective, subtotal) : 0;
  const total = subtotal + shipping;
  // Submitted values win over the saved address, so a failed attempt keeps what was typed.
  const dv = (k: string, fallback?: string | null) => state?.values?.[k] ?? fallback ?? "";
  const err = (k: string) => (f[k] ? { "aria-invalid": true, "aria-describedby": `${k}-error` } : {});

  return (
    <form
      // Dispatch manually instead of `action={…}`: a form action resets every field (even
      // controlled selects) after it runs, wiping the address on a validation error.
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => action(data));
      }}
      className="grid gap-10 lg:grid-cols-[1fr_24rem]"
      noValidate
    >
      <div className="space-y-10">
        <fieldset className="space-y-4">
          <legend className="mb-2 font-heading text-2xl italic">Холбоо барих</legend>
          <p className="text-sm text-muted-foreground">
            Баталгаажуулалт <span className="text-foreground">{email}</span> хаяг руу очно.
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="name" label="Хүлээн авагчийн нэр" error={f.name}>
              <Input id="name" name="name" autoComplete="name" defaultValue={dv("name", lastAddress?.name)} required {...err("name")} />
            </Field>
            <Field id="phone" label="Утас" error={f.phone}>
              <Input id="phone" name="phone" inputMode="numeric" autoComplete="tel" placeholder="99112233" defaultValue={dv("phone", lastAddress?.phone)} required {...err("phone")} />
            </Field>
          </div>
        </fieldset>

        <fieldset className="space-y-4">
          <legend className="mb-2 font-heading text-2xl italic">Хүргэлтийн хаяг</legend>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="province" label="Аймаг / хот" error={f.province}>
              <select id="province" name="province" className={selectCls} value={province} onChange={(e) => setProvince(e.target.value)} {...err("province")}>
                {PROVINCES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </Field>
            {province === ULAANBAATAR ? (
              <Field id="district" label="Дүүрэг" error={f.district}>
                <select
                  key="ub"
                  id="district"
                  name="district"
                  className={selectCls}
                  value={ubDistrict}
                  onChange={(e) => setUbDistrict(e.target.value)}
                  {...err("district")}
                >
                  <option value="" disabled>
                    Сонгох…
                  </option>
                  {UB_DISTRICTS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </Field>
            ) : (
              <Field id="district" label="Сум" error={f.district} hint="Хүргэлт аймгийн төв хүртэл.">
                <Input key="aimag" id="district" name="district" defaultValue={dv("district", lastAddress?.province === province ? lastAddress.district : "")} {...err("district")} />
              </Field>
            )}
            <Field id="khoroo" label={province === ULAANBAATAR ? "Хороо" : "Баг"} error={f.khoroo}>
              <Input id="khoroo" name="khoroo" placeholder={province === ULAANBAATAR ? "11-р хороо" : ""} defaultValue={dv("khoroo", lastAddress?.khoroo)} {...err("khoroo")} />
            </Field>
            <Field id="detail" label="Дэлгэрэнгүй хаяг" error={f.detail}>
              <Input id="detail" name="detail" autoComplete="street-address" placeholder="Байр, орц, давхар, тоот" defaultValue={dv("detail", lastAddress?.detail)} {...err("detail")} />
            </Field>
          </div>
        </fieldset>

        <fieldset className="space-y-3">
          <legend className="mb-2 font-heading text-2xl italic">Хүргэлт</legend>
          {methods.length === 0 ? (
            <p role="alert" className="rounded-xl bg-destructive/10 p-4 text-sm text-destructive">
              Таны сагсанд зөвхөн Улаанбаатарт хүргэгдэх том бараа байна. Хаягаа Улаанбаатар болгох эсвэл тэр барааг сагснаас хасна уу.
            </p>
          ) : (
            methods.map((m) => (
              <label
                key={m}
                className={cn("flex cursor-pointer items-center gap-3 rounded-xl border p-4 text-sm", effective === m && "border-primary bg-secondary/40")}
              >
                <input type="radio" name="method" value={m} checked={effective === m} onChange={() => setMethod(m)} className="accent-primary" />
                <span className="flex-1">
                  <span className="block font-medium">{SHIPPING_LABELS[m].title}</span>
                  <span className="text-muted-foreground">{SHIPPING_LABELS[m].eta}</span>
                </span>
                <span className="tabular-nums">{shippingCost(m, subtotal) === 0 ? "Үнэгүй" : formatMnt(shippingCost(m, subtotal))}</span>
              </label>
            ))
          )}
          {f.method && <p className="text-xs text-destructive">{f.method}</p>}
        </fieldset>

        <fieldset className="space-y-4">
          <legend className="mb-2 font-heading text-2xl italic">eBarimt</legend>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Баримтын төрөл">
            {(
              [
                ["consumer", "Хувь хүн"],
                ["business", "Байгууллага"],
              ] as const
            ).map(([v, l]) => (
              <label key={v} className={cn("flex cursor-pointer items-center gap-2 rounded-full border px-4 py-2 text-sm", ebarimtType === v && "border-primary bg-secondary/40")}>
                <input type="radio" name="ebarimtType" value={v} checked={ebarimtType === v} onChange={() => setEbarimtType(v)} className="accent-primary" />
                {l}
              </label>
            ))}
          </div>
          {ebarimtType === "business" ? (
            <Field id="regNo" label="Байгууллагын регистр" error={f.regNo}>
              <Input id="regNo" name="regNo" inputMode="numeric" maxLength={7} placeholder="7 оронтой" defaultValue={dv("regNo")} {...err("regNo")} />
            </Field>
          ) : (
            <Field id="consumerNo" label="eBarimt-ын код (заавал биш)" error={f.consumerNo} hint="8 оронтой кодоо оруулбал баримт таны бүртгэлд шууд орно.">
              <Input id="consumerNo" name="consumerNo" inputMode="numeric" maxLength={8} defaultValue={dv("consumerNo")} {...err("consumerNo")} />
            </Field>
          )}
        </fieldset>
      </div>

      <aside className="space-y-5 lg:sticky lg:top-24 lg:self-start" aria-label="Захиалгын дүн">
        <div className="space-y-4 rounded-2xl border bg-card p-5">
          <ul className="space-y-3">
            {lines.map((l) => (
              <li key={l.variantId} className="flex items-center gap-3 text-sm">
                <span className="relative h-14 w-11 shrink-0 overflow-hidden rounded-lg bg-secondary">
                  {l.image && <Image src={l.image} alt="" fill sizes="44px" className="object-cover" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{l.name}</span>
                  <span className="text-xs text-muted-foreground">{[l.color, l.size, `${l.qty} ш`].filter(Boolean).join(" · ")}</span>
                </span>
                <span className="tabular-nums">{formatMnt(l.priceMnt * l.qty)}</span>
              </li>
            ))}
          </ul>
          <dl className="space-y-2 border-t pt-4 text-sm">
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Барааны дүн</dt>
              <dd className="tabular-nums">{formatMnt(subtotal)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Хүргэлт</dt>
              <dd className="tabular-nums">{effective ? (shipping === 0 ? "Үнэгүй" : formatMnt(shipping)) : "—"}</dd>
            </div>
            <div className="flex justify-between border-t pt-2 text-base">
              <dt>Нийт</dt>
              <dd className="tabular-nums" data-testid="checkout-total">
                {formatMnt(total)}
              </dd>
            </div>
            {VAT_ENABLED && <p className="text-xs text-muted-foreground">НӨАТ {formatMnt(includedVat(total, true))} багтсан.</p>}
          </dl>
        </div>
        {state?.error && (
          <p role="alert" className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">
            {state.error}
          </p>
        )}
        <Button type="submit" className="h-12 w-full rounded-full" disabled={pending || !effective}>
          {pending ? "Нэхэмжлэх үүсгэж байна…" : `QPay-ээр төлөх · ${formatMnt(total)}`}
        </Button>
        <p className="text-center text-xs text-muted-foreground">Төлбөр хийх хүртэл бараа 30 минут танд хадгалагдана.</p>
      </aside>
    </form>
  );
}
