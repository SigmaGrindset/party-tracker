import { opSchema } from "@/rules/sheet";
import { loadCharacter, saveOp } from "@/server/characters";
import { asOwner, badRequest } from "@/server/owner";

export function GET(request: Request) {
  return asOwner(request, async (email) => {
    const loaded = await loadCharacter(email);
    return loaded && { status: 200, body: loaded };
  });
}

export function POST(request: Request) {
  return asOwner(request, async (email) => {
    const op = opSchema.safeParse(await request.json().catch(() => null));
    if (!op.success) return badRequest;
    const result = await saveOp(email, op.data);
    if (!result) return null;
    const { saved, ...body } = result;
    return { status: saved ? 200 : 409, body };
  });
}
