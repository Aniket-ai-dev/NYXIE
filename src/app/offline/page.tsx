import Link from "next/link";
import {
  MemphisGeometricHeader,
  NyxeMiniBadge,
} from "@/components/ui/neo-artwork";

export default function OfflineFallbackPage() {
  return (
    <div className="min-h-screen brutal-dots-yellow flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md overflow-hidden rounded-[26px] border-2 border-[#111111] bg-[#FFFDF7] text-center text-[#111111] shadow-[5px_5px_0_#111111]">
        <MemphisGeometricHeader className="h-20 border-b-2 border-[#111111] bg-[#FAF6EE]" />
        <div className="p-7 sm:p-8">
          <NyxeMiniBadge className="mx-auto h-12 w-12 sm:h-12 sm:w-12" />
          <h1 className="mt-5 text-2xl font-extrabold tracking-tight">
            You&apos;re currently offline
          </h1>
          <p className="mt-2 text-sm font-medium text-[#434343]">
            Any draft tasks, transactions, or grocery items created offline are
            saved safely in IndexedDB on this device and will automatically replay
            when connection returns.
          </p>
          <div className="mt-6 flex justify-center">
            <Link
              href="/dashboard"
              className="inline-flex min-h-[46px] items-center rounded-xl border-2 border-[#111111] bg-[#F4D738] px-6 text-sm font-extrabold text-[#111111] shadow-[3px_3px_0_#111111] hover:bg-[#FFDB58] brutal-press"
            >
              Retry Workspace
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
