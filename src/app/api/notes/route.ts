import { z } from "zod";
import { saveNotes } from "@/server/characters";
import { asOwner, badRequest } from "@/server/owner";

// The box stops at 10,000 characters. The extra room is for two versions kept after a conflict.
const bodySchema = z.object({ notes: z.string().max(50_000), base: z.number().int().min(1) });

export function PUT(request: Request) {
  return asOwner(request, async (email) => {
    const body = bodySchema.safeParse(await request.json().catch(() => null));
    if (!body.success) return badRequest;
    const result = await saveNotes(email, body.data.notes, body.data.base);
    if (!result) return null;
    const { saved, notes, notesVersion } = result;
    return saved ? { status: 200, body: { notesVersion } } : { status: 409, body: { notes, notesVersion } };
  });
}
