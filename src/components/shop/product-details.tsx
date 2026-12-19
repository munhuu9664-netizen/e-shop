"use client";

import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import type { CatalogProduct } from "@/lib/catalog-types";
import { FREE_SHIPPING_THRESHOLD_MNT, SHIPPING_RATES_MNT } from "@/lib/constants";
import { formatMnt } from "@/lib/money";

export function ProductDetails({ product }: { product: CatalogProduct }) {
  return (
    <Accordion defaultValue={["details"]} className="border-t">
      <AccordionItem value="details">
        <AccordionTrigger className="py-5 text-base">Дэлгэрэнгүй</AccordionTrigger>
        <AccordionContent className="space-y-4 pb-6 text-muted-foreground">
          <p>{product.description}</p>
          {product.highlights.length > 0 && (
            <ul className="list-disc space-y-1 pl-5">
              {product.highlights.map((h) => (
                <li key={h}>{h}</li>
              ))}
            </ul>
          )}
        </AccordionContent>
      </AccordionItem>
      {product.specs.length > 0 && (
        <AccordionItem value="specs">
          <AccordionTrigger className="py-5 text-base">Үзүүлэлт</AccordionTrigger>
          <AccordionContent className="pb-6">
            <dl className="divide-y text-sm">
              {product.specs.map(([label, value]) => (
                <div key={label} className="grid grid-cols-2 gap-4 py-2.5">
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          </AccordionContent>
        </AccordionItem>
      )}
      <AccordionItem value="shipping">
        <AccordionTrigger className="py-5 text-base">Хүргэлт ба буцаалт</AccordionTrigger>
        <AccordionContent className="space-y-2 pb-6 text-sm text-muted-foreground">
          <p>
            Улаанбаатар: стандарт {formatMnt(SHIPPING_RATES_MNT.standard)} (1–3 хоног), шуурхай {formatMnt(SHIPPING_RATES_MNT.express)} (тэр өдөртөө).{" "}
            {formatMnt(FREE_SHIPPING_THRESHOLD_MNT)}-өөс дээш захиалгад стандарт хүргэлт үнэгүй.
          </p>
          {product.deliveryZone === "ulaanbaatar_only" ? (
            <p className="text-foreground">Энэ барааг зөвхөн Улаанбаатар хотод хүргэнэ.</p>
          ) : (
            <p>Аймгийн төв: {formatMnt(SHIPPING_RATES_MNT.rural)} (3–7 хоног).</p>
          )}
          <p>
            Буцаалтын нөхцөлийг{" "}
            <a href="/legal/shipping-returns" className="underline underline-offset-4">
              хүргэлт ба буцаалтын хуудаснаас
            </a>{" "}
            харна уу.
          </p>
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  );
}
