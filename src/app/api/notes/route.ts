import { z } from "zod";
import { MAX_TRIED } from "@/rules/saving";
import { saveNotes } from "@/server/characters";
import { asOwner, badRequest } from "@/server/owner";

// The box stops at 10,000 characters. The extra room is for two versions kept after a conflict.
const bodySchema = z.object({
  id: z.uuid(),
  notes: z.string().max(50_000),
  base: z.number().int().min(1),
  tried: z.array(z.uuid()).max(MAX_TRIED),
});

export function PUT(request: Request) {
  return asOwner(request, async (email) => {
    const body = bodySchema.safeParse(await request.json().catch(() => null));
    if (!body.success) return badRequest;
    const result = await saveNotes(email, body.data);
    if (!result) return null;
    const { saved, ...current } = result;
    return { status: saved ? 200 : 409, body: current };
  });
}
