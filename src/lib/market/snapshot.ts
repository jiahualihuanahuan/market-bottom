import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const inquiryInput = z.object({
  name: z.string().trim().min(1).max(80),
  email: z.string().trim().email().max(160),
  message: z.string().trim().min(4).max(4000),
});

export const getMarketSnapshot = createServerFn({ method: "GET" }).handler(async () => {
  const { loadSnapshot } = await import("./yahoo.server");
  return loadSnapshot(false);
});

export const refreshMarketSnapshot = createServerFn({ method: "POST" }).handler(async () => {
  const { loadSnapshot } = await import("./yahoo.server");
  return loadSnapshot(true);
});

export const submitInquiry = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => inquiryInput.parse(input))
  .handler(async ({ data }) => {
    const { saveInquiry } = await import("./store.server");
    await saveInquiry(data);
    return { ok: true as const };
  });

