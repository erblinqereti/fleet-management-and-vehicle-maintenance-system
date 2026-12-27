import { Car } from "lucide-react";
import { getSettings } from "@/server/settings";

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  const { companyName } = await getSettings();
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-side p-4">
      <p className="mb-6 flex items-center gap-3 text-lg font-semibold text-white">
        <span className="flex size-10 items-center justify-center rounded-xl bg-[#155eef]"><Car className="size-5" aria-hidden /></span>{companyName}
      </p>
      <div className="w-full max-w-sm rounded-2xl bg-card p-6 shadow-pop sm:p-7">{children}</div>
    </main>
  );
}
