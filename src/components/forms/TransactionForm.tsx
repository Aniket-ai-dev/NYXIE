"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  Button,
  EditorialCard,
  Input,
  Label,
  Select,
  StatusBanner,
  Textarea,
} from "@/components/ui/primitives";
import { minorToDecimalInput, parseMajorToMinor } from "@/lib/money";
import { mutateWithOfflineFallback } from "@/lib/offline/sync-engine";
import type { BudgetRow, TransactionRow, WalletRow } from "@/modules/finance/types";

const formSchema = z.object({
  type: z.enum(["income", "expense", "transfer"]),
  status: z.enum(["planned", "reserved", "actual", "cancelled"]),
  amountMajor: z
    .string()
    .trim()
    .regex(/^\d+(\.\d{1,2})?$/, "Enter a valid non-negative amount (max 2 decimals)."),
  currency: z.string().length(3),
  merchant_or_title: z.string().trim().min(1, "Title or merchant is required.").max(140),
  category_name: z.string().trim().min(1, "Category is required.").max(60),
  payment_method: z.string().trim().min(1).max(40),
  wallet_id: z.string(),
  budget_id: z.string(),
  occurred_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  notes: z.string().max(1000),
});

type FormValues = z.infer<typeof formSchema>;

export function TransactionForm({
  currency,
  wallets,
  budgets,
  existing,
}: {
  currency: string;
  wallets: WalletRow[];
  budgets: BudgetRow[];
  existing?: TransactionRow;
}) {
  const router = useRouter();
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const [serverError, setServerError] = useState<string | null>(null);
  const [receiptPath, setReceiptPath] = useState<string | null>(
    existing?.receipt_path ?? null
  );
  const [uploadingReceipt, setUploadingReceipt] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      type: existing?.type ?? "expense",
      status: existing?.status ?? "actual",
      amountMajor: existing
        ? minorToDecimalInput(existing.amount_minor, existing.currency)
        : "",
      currency: existing?.currency ?? currency,
      merchant_or_title: existing?.merchant_or_title ?? "",
      category_name: existing?.category_name ?? "Groceries",
      payment_method: existing?.payment_method ?? "upi",
      wallet_id: existing?.wallet_id ?? wallets[0]?.id ?? "",
      budget_id: existing?.budget_id ?? budgets[0]?.id ?? "",
      occurred_date: (existing?.occurred_at ?? new Date().toISOString()).slice(
        0,
        10
      ),
      notes: existing?.notes ?? "",
    },
  });

  async function handleReceiptChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingReceipt(true);
    setServerError(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/finance/receipts", {
        method: "POST",
        body: fd,
      });
      const json = (await res.json()) as { receipt_path?: string; error?: string };
      if (!res.ok) {
        throw new Error(json.error ?? "Receipt upload failed.");
      }
      setReceiptPath(json.receipt_path ?? null);
    } catch (err) {
      setServerError(
        err instanceof Error ? err.message : "Failed to upload receipt."
      );
    } finally {
      setUploadingReceipt(false);
    }
  }

  async function onSubmit(values: FormValues) {
    setServerError(null);
    try {
      const amountMinor = parseMajorToMinor(values.amountMajor, values.currency);
      const occurredAtIso = new Date(`${values.occurred_date}T12:00:00.000Z`).toISOString();

      const payload = {
        type: values.type,
        status: values.status,
        amount_minor: amountMinor,
        currency: values.currency,
        merchant_or_title: values.merchant_or_title,
        category_name: values.category_name,
        payment_method: values.payment_method,
        wallet_id: values.wallet_id || null,
        budget_id: values.budget_id || null,
        occurred_at: occurredAtIso,
        notes: values.notes,
        receipt_path: receiptPath,
        source_module: existing?.source_module ?? "manual",
      };

      const url = existing
        ? `/api/finance/transactions/${existing.id}`
        : "/api/finance/transactions";
      const method = existing ? "PATCH" : "POST";

      const result = await mutateWithOfflineFallback({
        endpoint: url,
        method,
        payload,
        entityType: "transaction",
        title: `${values.type}: ${values.merchant_or_title}`,
        idempotencyKey,
      });

      if (result.queuedOffline) {
        window.dispatchEvent(new Event("lifeos:queue-updated"));
        router.push("/finance/transactions");
        return;
      }

      if (!result.responseOk) {
        throw new Error(result.error ?? "Failed to save transaction.");
      }

      router.push("/finance/transactions");
      router.refresh();
    } catch (err) {
      setServerError(
        err instanceof Error ? err.message : "Could not save transaction."
      );
    }
  }

  return (
    <EditorialCard>
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
        {serverError ? <StatusBanner tone="error" message={serverError} /> : null}

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <Label htmlFor="type">Type</Label>
            <Select id="type" {...register("type")}>
              <option value="expense">Expense</option>
              <option value="income">Income</option>
              <option value="transfer">Transfer</option>
            </Select>
          </div>
          <div>
            <Label htmlFor="status">Status (Actual vs. Planned)</Label>
            <Select id="status" {...register("status")}>
              <option value="actual">Actual (Confirmed)</option>
              <option value="planned">Planned (Excluded from actuals)</option>
              <option value="reserved">Reserved (Held)</option>
              <option value="cancelled">Cancelled</option>
            </Select>
          </div>
          <div>
            <Label htmlFor="amountMajor">Amount ({currency})</Label>
            <Input
              id="amountMajor"
              inputMode="decimal"
              placeholder="450.00"
              {...register("amountMajor")}
            />
            {errors.amountMajor ? (
              <p className="mt-1 text-xs text-red-700">
                {errors.amountMajor.message}
              </p>
            ) : null}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="merchant_or_title">Merchant or Title</Label>
            <Input
              id="merchant_or_title"
              placeholder="e.g. Monthly Rice & Dal"
              {...register("merchant_or_title")}
            />
            {errors.merchant_or_title ? (
              <p className="mt-1 text-xs text-red-700">
                {errors.merchant_or_title.message}
              </p>
            ) : null}
          </div>
          <div>
            <Label htmlFor="category_name">Category</Label>
            <Input
              id="category_name"
              placeholder="Groceries, Rent, Utilities..."
              {...register("category_name")}
            />
          </div>
          <div>
            <Label htmlFor="wallet_id">Wallet / Account</Label>
            <Select id="wallet_id" {...register("wallet_id")}>
              <option value="">No wallet selected</option>
              {wallets.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name} ({w.type.toUpperCase()})
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="budget_id">Budget</Label>
            <Select id="budget_id" {...register("budget_id")}>
              <option value="">Unassigned</option>
              {budgets.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="payment_method">Payment Method</Label>
            <Select id="payment_method" {...register("payment_method")}>
              <option value="upi">UPI</option>
              <option value="cash">Cash</option>
              <option value="bank_transfer">Bank Transfer</option>
              <option value="debit_card">Debit Card</option>
              <option value="credit_card">Credit Card</option>
            </Select>
          </div>
          <div>
            <Label htmlFor="occurred_date">Date</Label>
            <Input id="occurred_date" type="date" {...register("occurred_date")} />
          </div>
        </div>

        <div>
          <Label htmlFor="receipt">Optional Receipt Attachment (PNG/JPG/WebP/PDF, max 5MB)</Label>
          <Input
            id="receipt"
            type="file"
            accept="image/png,image/jpeg,image/webp,application/pdf"
            onChange={handleReceiptChange}
            className="pt-2"
          />
          {uploadingReceipt ? (
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Uploading receipt...
            </p>
          ) : receiptPath ? (
            <p className="mt-1 text-xs text-emerald-700">
              Attached: {receiptPath.split("/").pop()}
            </p>
          ) : null}
        </div>

        <div>
          <Label htmlFor="notes">Notes</Label>
          <Textarea id="notes" placeholder="Optional details..." {...register("notes")} />
        </div>

        <div className="flex flex-wrap justify-end gap-3">
          <Button
            type="button"
            variant="ghost"
            onClick={() => router.back()}
          >
            Cancel
          </Button>
          <Button type="submit" disabled={isSubmitting || uploadingReceipt} size="lg">
            {isSubmitting
              ? "Saving..."
              : existing
                ? "Update Transaction"
                : "Confirm & Save Transaction"}
          </Button>
        </div>
      </form>
    </EditorialCard>
  );
}
