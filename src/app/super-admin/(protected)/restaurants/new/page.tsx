import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { createRestaurantAction } from "@/app/super-admin/actions";
import { RestaurantForm } from "@/components/super-admin/RestaurantForm";

export default async function NewRestaurantPage({
  searchParams
}: {
  searchParams: Promise<{ error?: string; product?: string }>;
}) {
  const query = await searchParams;

  if (query.product === "staff") {
    const field = "mt-1 block w-full rounded-lg border border-stone-300 px-3 py-3";
    return (
      <main className="mx-auto max-w-lg px-4 py-10">
        <Link className="font-bold text-leaf" href="/super-admin/restaurants/new">All products</Link>
        <h1 className="mt-6 text-3xl font-black">Start a Staff trial</h1>
        <p className="my-3 text-stone-600">One UAE location, up to 25 employees. The 14-day trial starts when you create this private workspace. No automatic charge.</p>
        {query.error && <p role="alert">{query.error}</p>}
        <form action={createRestaurantAction} className="space-y-4 rounded-2xl border bg-white p-6">
          <input type="hidden" name="product" value="staff" />
          <input type="hidden" name="country_code" value="AE" />
          <label className="block">Restaurant name<input className={field} name="name" required maxLength={100} /></label>
          <label className="block">Owner email<input className={field} name="owner_email" type="email" required /></label>
          <label className="block">WhatsApp contact<input className={field} name="whatsapp_number" type="tel" required /></label>
          <label className="block"><input name="send_owner_invite" type="checkbox" defaultChecked /> Email owner invitation</label>
          <button className="rounded-lg bg-leaf px-5 py-3 font-bold text-white">Create Staff workspace</button>
        </form>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-4xl px-4 py-6 sm:px-6 lg:px-8">
      <Link className="inline-flex items-center gap-2 text-sm font-black text-stone-600" href="/super-admin/restaurants">
        <ArrowLeft size={17} />
        Restaurants
      </Link>
      <div className="mt-5">
        <p className="text-sm font-black uppercase text-leaf">New account</p>
        <Link className="my-4 block rounded-xl bg-mint p-4 font-bold text-leaf" href="/super-admin/restaurants/new?product=staff">
          Staff only · 14-day trial · AED 49/month or AED 490/year →
        </Link>
        <h1 className="mt-1 text-3xl font-black">Create restaurant</h1>
        <p className="mt-2 text-stone-600">
          This creates the restaurant workspace, public menu URL, owner record, and onboarding checklist.
        </p>
      </div>

      {query.error ? (
        <p className="mt-5 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-bold text-rose-700">
          {query.error}
        </p>
      ) : null}

      <section className="mt-6 rounded-lg border border-stone-200 bg-white p-5 shadow-sm sm:p-7">
        <RestaurantForm action={createRestaurantAction} mode="create" />
      </section>
    </main>
  );
}
