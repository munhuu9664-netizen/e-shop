import Link from "next/link";
import { STORE_NAME, STORE_TAGLINE } from "@/lib/constants";
import { LogoMark } from "./logo";

const COLUMNS = [
  {
    title: "Дэлгүүр",
    links: [
      { href: "/products", label: "Бүх бараа" },
      { href: "/products?sort=newest", label: "Шинэ ирсэн" },
      { href: "/categories/living", label: "Тавилга" },
      { href: "/categories/knitwear", label: "Ноосон хувцас" },
    ],
  },
  {
    title: "Бүртгэл",
    links: [
      { href: "/account", label: "Миний бүртгэл" },
      { href: "/account/orders", label: "Захиалгууд" },
      { href: "/wishlist", label: "Хадгалсан бараа" },
    ],
  },
  {
    title: "Тусламж",
    links: [
      { href: "/legal/shipping-returns", label: "Хүргэлт ба буцаалт" },
      { href: "/legal/terms", label: "Үйлчилгээний нөхцөл" },
      { href: "/legal/privacy", label: "Нууцлалын бодлого" },
    ],
  },
];

export function SiteFooter() {
  return (
    <footer className="dark mt-24">
      <div className="mx-auto grid max-w-7xl gap-12 px-6 py-16 md:grid-cols-4">
        <div className="space-y-3">
          <div className="flex items-center gap-2.5">
            <LogoMark className="size-7" />
            <span className="font-heading text-xl italic">{STORE_NAME}</span>
          </div>
          <p className="text-sm text-muted-foreground">{STORE_TAGLINE}</p>
        </div>
        {COLUMNS.map((col) => (
          <nav key={col.title} aria-label={col.title} className="space-y-3">
            <h2 className="font-sans text-sm">{col.title}</h2>
            <ul className="space-y-2 text-sm text-muted-foreground">
              {col.links.map((l) => (
                <li key={l.href}>
                  <Link href={l.href} className="hover:text-foreground">
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>
      <div className="border-t">
        <div className="mx-auto flex max-w-7xl flex-col gap-2 px-6 py-6 text-xs text-muted-foreground sm:flex-row sm:justify-between">
          <p>Төлбөрийг QPay (Verify.MN)-ээр аюулгүй хүлээн авна.</p>
          <p>
            © {STORE_NAME}
          </p>
        </div>
      </div>
    </footer>
  );
}
