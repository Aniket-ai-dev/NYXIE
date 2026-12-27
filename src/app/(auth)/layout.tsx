import Link from "next/link";
import {
  MemphisGeometricHeader,
  NyxeMiniBadge,
} from "@/components/ui/neo-artwork";
import { APP_CONFIG } from "@/lib/config";

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen brutal-dots-yellow flex flex-col justify-center px-4 py-10 sm:px-6">
      <div className="mx-auto w-full max-w-md">
        <Link
          href="/"
          className="mb-6 flex items-center justify-center gap-2.5 text-[#111111]"
        >
          <NyxeMiniBadge />
          <span className="text-lg font-extrabold tracking-tight">
            {APP_CONFIG.appName}
          </span>
        </Link>
        <div className="overflow-hidden rounded-[26px] border-2 border-[#111111] bg-[#FFFDF7] text-[#111111] shadow-[5px_5px_0_#111111]">
          <MemphisGeometricHeader className="h-20 border-b-2 border-[#111111] bg-[#FAF6EE]" />
          <div className="p-6 sm:p-8">{children}</div>
        </div>
      </div>
    </div>
  );
}
