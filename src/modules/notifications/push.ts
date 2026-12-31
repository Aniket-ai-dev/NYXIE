import crypto from "node:crypto";
import https from "node:https";
import {
  generateRequestDetails,
  type RequestDetails,
  type SendResult,
} from "web-push";
import {
  assertSafePushEndpointResolved,
  createSsrfSafePushAgent,
  isAllowedPushEndpointUrl,
} from "@/lib/security/push-url";
import { getServerEnv } from "@/lib/env";
import type { PushSubscriptionRow } from "./types";

export type VapidIssueCode =
  | "MISSING_PUBLIC_KEY"
  | "MISSING_PRIVATE_KEY"
  | "MISSING_SUBJECT"
  | "INVALID_SUBJECT"
  | "INVALID_PUBLIC_KEY"
  | "INVALID_PRIVATE_KEY"
  | "KEY_PAIR_MISMATCH";

export interface VapidStatus {
  configured: boolean;
  keyPairValid: boolean;
  issue: VapidIssueCode | null;
  publicKey: string;
}

export type WebPushErrorCode =
  | "VAPID_NOT_CONFIGURED"
  | "VAPID_KEY_MISMATCH"
  | "SUBSCRIPTION_EXPIRED"
  | "VAPID_AUTH_REJECTED"
  | "PUSH_RATE_LIMITED"
  | "INVALID_SUBSCRIPTION"
  | "PUSH_FAILED";

export interface WebPushSendResult {
  delivered: boolean;
  gone: boolean;
  statusCode: number;
  endpointHost: string;
  errorCode?: WebPushErrorCode;
  error?: string;
}

export const MAX_PUSH_RESPONSE_BYTES = 65_536; // 64 KiB hard cap

export type PushTransportFn = (
  requestDetails: RequestDetails,
  agent: https.Agent,
  timeoutMs: number
) => Promise<Pick<SendResult, "statusCode" | "body">>;

let overridePushTransport: PushTransportFn | null = null;

export function setPushTransportForTest(fn: PushTransportFn | null): void {
  overridePushTransport = fn;
}

/**
 * Bounded, SSRF-safe HTTPS transport replacing `web-push.sendNotification()` so:
 *  - `options.agent` (connection-time DNS validation) is ALWAYS enforced
 *  - `proxy` / `HTTPS_PROXY` / `HTTP_PROXY` are never used
 *  - HTTP 3xx redirects are never followed
 *  - Upstream response bodies are destroyed immediately if > 64 KiB
 */
export function sendBoundedPushHttpsRequest(
  requestDetails: RequestDetails,
  agent: https.Agent,
  timeoutMs: number,
  maxBytes = MAX_PUSH_RESPONSE_BYTES
): Promise<Pick<SendResult, "statusCode" | "body">> {
  return new Promise((resolve, reject) => {
    const parsed = new URL(requestDetails.endpoint);
    const req = https.request(
      {
        hostname: parsed.hostname,
        port: parsed.port ? Number(parsed.port) : 443,
        path: parsed.pathname + parsed.search,
        method: requestDetails.method,
        headers: requestDetails.headers,
        agent,
        timeout: timeoutMs,
      },
      (res) => {
        const chunks: Buffer[] = [];
        let totalBytes = 0;
        let settled = false;

        res.on("data", (chunk: Buffer | string) => {
          if (settled) return;
          const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          totalBytes += buf.length;
          if (totalBytes > maxBytes) {
            settled = true;
            res.destroy();
            req.destroy();
            reject(
              Object.assign(
                new Error(`Push response exceeded ${maxBytes} byte limit.`),
                { statusCode: res.statusCode ?? 0 }
              )
            );
            return;
          }
          chunks.push(buf);
        });

        res.on("error", (err) => {
          if (!settled) {
            settled = true;
            reject(err);
          }
        });

        res.on("end", () => {
          if (settled) return;
          settled = true;
          const statusCode = res.statusCode ?? 0;
          const body = Buffer.concat(chunks).toString("utf8");
          if (statusCode < 200 || statusCode > 299) {
            reject(
              Object.assign(new Error(`Unexpected push status HTTP ${statusCode}.`), {
                statusCode,
                body,
              })
            );
          } else {
            resolve({ statusCode, body });
          }
        });
      }
    );

    req.on("timeout", () => {
      req.destroy(new Error("Socket timeout"));
    });
    req.on("error", (err) => {
      reject(err);
    });

    if (requestDetails.body) {
      req.write(requestDetails.body);
    }
    req.end();
  });
}

const BASE64URL_UNPADDED_RE = /^[A-Za-z0-9_-]+$/;

export function getEndpointHost(endpoint: string): string {
  try {
    return new URL(endpoint).hostname || "unknown";
  } catch {
    return "invalid-url";
  }
}

function isValidVapidSubject(subject: string): boolean {
  try {
    const parsed = new URL(subject);
    return parsed.protocol === "mailto:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function getVapidStatus(): VapidStatus {
  const { vapidPublicKey, vapidPrivateKey, vapidSubject } = getServerEnv();

  if (!vapidPublicKey) {
    return {
      configured: false,
      keyPairValid: false,
      issue: "MISSING_PUBLIC_KEY",
      publicKey: "",
    };
  }
  if (!vapidPrivateKey) {
    return {
      configured: false,
      keyPairValid: false,
      issue: "MISSING_PRIVATE_KEY",
      publicKey: vapidPublicKey,
    };
  }
  if (!vapidSubject) {
    return {
      configured: false,
      keyPairValid: false,
      issue: "MISSING_SUBJECT",
      publicKey: vapidPublicKey,
    };
  }
  if (!isValidVapidSubject(vapidSubject)) {
    return {
      configured: true,
      keyPairValid: false,
      issue: "INVALID_SUBJECT",
      publicKey: vapidPublicKey,
    };
  }
  if (!BASE64URL_UNPADDED_RE.test(vapidPublicKey)) {
    return {
      configured: true,
      keyPairValid: false,
      issue: "INVALID_PUBLIC_KEY",
      publicKey: vapidPublicKey,
    };
  }
  if (!BASE64URL_UNPADDED_RE.test(vapidPrivateKey)) {
    return {
      configured: true,
      keyPairValid: false,
      issue: "INVALID_PRIVATE_KEY",
      publicKey: vapidPublicKey,
    };
  }

  let pubBuf: Buffer;
  let privBuf: Buffer;
  try {
    pubBuf = Buffer.from(vapidPublicKey, "base64url");
    privBuf = Buffer.from(vapidPrivateKey, "base64url");
  } catch {
    return {
      configured: true,
      keyPairValid: false,
      issue: "INVALID_PUBLIC_KEY",
      publicKey: vapidPublicKey,
    };
  }

  if (pubBuf.length !== 65 || pubBuf[0] !== 0x04) {
    return {
      configured: true,
      keyPairValid: false,
      issue: "INVALID_PUBLIC_KEY",
      publicKey: vapidPublicKey,
    };
  }
  if (privBuf.length !== 32) {
    return {
      configured: true,
      keyPairValid: false,
      issue: "INVALID_PRIVATE_KEY",
      publicKey: vapidPublicKey,
    };
  }

  try {
    const ecdh = crypto.createECDH("prime256v1");
    ecdh.setPrivateKey(privBuf);
    const derivedPublic = ecdh.getPublicKey();
    if (!derivedPublic.equals(pubBuf)) {
      return {
        configured: true,
        keyPairValid: false,
        issue: "KEY_PAIR_MISMATCH",
        publicKey: vapidPublicKey,
      };
    }
  } catch {
    return {
      configured: true,
      keyPairValid: false,
      issue: "INVALID_PRIVATE_KEY",
      publicKey: vapidPublicKey,
    };
  }

  return {
    configured: true,
    keyPairValid: true,
    issue: null,
    publicKey: vapidPublicKey,
  };
}

export function isVapidConfigured(): boolean {
  const status = getVapidStatus();
  return status.configured && status.keyPairValid;
}

function sanitizeRemotePushBody(body: unknown): string {
  if (typeof body !== "string") return "";
  return body
    .replace(/https?:\/\/\S+/g, "[url]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 160);
}

function normalizeActionPath(url?: string): string {
  if (url && url.startsWith("/") && !url.startsWith("//") && !url.includes("\\")) {
    return url;
  }
  return "/notifications";
}

export async function sendWebPushNotification(
  subscription: PushSubscriptionRow,
  payload: { title: string; body: string; url?: string; tag?: string },
  options?: {
    ttl?: number;
    urgency?: "very-low" | "low" | "normal" | "high";
    timeoutMs?: number;
  }
): Promise<WebPushSendResult> {
  const endpointHost = getEndpointHost(subscription.endpoint);
  const vapidStatus = getVapidStatus();

  if (!vapidStatus.configured) {
    console.warn("[web-push] Skipped: VAPID not configured", {
      issue: vapidStatus.issue,
      endpointHost,
    });
    return {
      delivered: false,
      gone: false,
      statusCode: 0,
      endpointHost,
      errorCode: "VAPID_NOT_CONFIGURED",
      error: vapidStatus.issue ?? "VAPID_NOT_CONFIGURED",
    };
  }

  if (!vapidStatus.keyPairValid) {
    console.error("[web-push] Aborted: VAPID keypair/subject invalid", {
      issue: vapidStatus.issue,
      endpointHost,
    });
    return {
      delivered: false,
      gone: false,
      statusCode: 0,
      endpointHost,
      errorCode: "VAPID_KEY_MISMATCH",
      error: vapidStatus.issue ?? "VAPID_KEY_MISMATCH",
    };
  }

  if (!isAllowedPushEndpointUrl(subscription.endpoint)) {
    return {
      delivered: false,
      gone: false,
      statusCode: 0,
      endpointHost,
      errorCode: "INVALID_SUBSCRIPTION",
      error: "Push subscription endpoint is not an approved Web Push provider.",
    };
  }

  try {
    await assertSafePushEndpointResolved(subscription.endpoint);
  } catch (err) {
    return {
      delivered: false,
      gone: false,
      statusCode: 0,
      endpointHost,
      errorCode: "INVALID_SUBSCRIPTION",
      error:
        err instanceof Error
          ? err.message
          : "Push subscription endpoint failed SSRF validation.",
    };
  }

  const { vapidPrivateKey, vapidSubject } = getServerEnv();
  const safeAgent = createSsrfSafePushAgent();

  try {
    const requestDetails = generateRequestDetails(
      {
        endpoint: subscription.endpoint,
        keys: {
          p256dh: subscription.p256dh,
          auth: subscription.auth,
        },
      },
      JSON.stringify({
        title: payload.title,
        body: payload.body,
        url: normalizeActionPath(payload.url),
        tag: payload.tag ?? "nyxie-notification",
      }),
      {
        vapidDetails: {
          subject: vapidSubject,
          publicKey: vapidStatus.publicKey,
          privateKey: vapidPrivateKey,
        },
        TTL: options?.ttl ?? 86_400,
        urgency: options?.urgency ?? "high",
        timeout: options?.timeoutMs ?? 10_000,
      }
    );
    const transport = overridePushTransport ?? sendBoundedPushHttpsRequest;
    const res = await transport(
      requestDetails,
      safeAgent,
      options?.timeoutMs ?? 10_000
    );

    const statusCode =
      typeof res === "object" && res !== null && "statusCode" in res
        ? Number((res as { statusCode: number }).statusCode)
        : 201;

    // Treat any 3xx redirect response as rejected rather than following it
    if (statusCode >= 300 && statusCode < 400) {
      return {
        delivered: false,
        gone: false,
        statusCode,
        endpointHost,
        errorCode: "PUSH_FAILED",
        error: `Push redirect rejected (HTTP ${statusCode}).`,
      };
    }

    console.info("[web-push] Delivered", { endpointHost, statusCode });
    return {
      delivered: true,
      gone: false,
      statusCode,
      endpointHost,
    };
  } catch (err: unknown) {
    const statusCode =
      typeof err === "object" && err !== null && "statusCode" in err
        ? Number((err as { statusCode: number }).statusCode)
        : 0;
    const remoteBody =
      typeof err === "object" && err !== null && "body" in err
        ? sanitizeRemotePushBody((err as { body?: unknown }).body)
        : "";
    const message = err instanceof Error ? err.message : "PUSH_FAILED";

    if (statusCode === 404 || statusCode === 410) {
      console.warn("[web-push] Subscription expired; marking inactive", {
        endpointHost,
        statusCode,
      });
      return {
        delivered: false,
        gone: true,
        statusCode,
        endpointHost,
        errorCode: "SUBSCRIPTION_EXPIRED",
        error: `Push subscription expired (HTTP ${statusCode}).`,
      };
    }

    const errorCode: WebPushErrorCode =
      statusCode === 401 || statusCode === 403
        ? "VAPID_AUTH_REJECTED"
        : statusCode === 429
          ? "PUSH_RATE_LIMITED"
          : statusCode === 400
            ? "INVALID_SUBSCRIPTION"
            : "PUSH_FAILED";

    const detail = remoteBody
      ? `HTTP ${statusCode}: ${remoteBody}`
      : statusCode > 0
        ? `HTTP ${statusCode}: ${message}`
        : message;

    console.error("[web-push] Delivery failed", {
      endpointHost,
      statusCode,
      errorCode,
      detail,
    });

    return {
      delivered: false,
      gone: false,
      statusCode,
      endpointHost,
      errorCode,
      error: detail.slice(0, 220),
    };
  }
}
