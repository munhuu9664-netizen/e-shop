// Shared frame and typography for the three legal drafts; each page renders <LegalHeader>.
export default function LegalLayout({ children }: LayoutProps<"/legal">) {
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6 sm:py-14">
      <article className="space-y-4 text-[15px] leading-7 [&_a]:underline [&_a]:underline-offset-4 [&_h1]:pt-4 [&_h1]:text-4xl [&_h1]:leading-tight [&_h2]:pt-6 [&_h2]:text-2xl [&_h3]:pt-2 [&_h3]:font-sans [&_h3]:text-base [&_h3]:font-medium [&_li]:pl-1 [&_ol]:list-decimal [&_ol]:space-y-1.5 [&_ol]:pl-5 [&_td]:border-b [&_td]:py-2 [&_td]:pr-3 [&_td]:align-top [&_th]:border-b [&_th]:py-2 [&_th]:pr-3 [&_th]:text-left [&_th]:font-medium [&_ul]:list-disc [&_ul]:space-y-1.5 [&_ul]:pl-5">
        {children}
      </article>
    </main>
  );
}
