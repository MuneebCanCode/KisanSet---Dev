import { Router } from "express";
import { requireAuth } from "../services/auth.js";
import { createServiceRoleClient } from "../lib/supabase.js";
import { profileSchema } from "../lib/schemas.js";

const router = Router();

router.post("/profile", requireAuth, async (req, res) => {
  const user = req.user!;

  const result = profileSchema.safeParse(req.body);
  if (!result.success) {
    const fieldErrors = result.error.issues.map((issue) => ({
      field: issue.path.join("."),
      message: issue.message,
    }));
    res.status(422).json({ error: "Validation failed", details: fieldErrors });
    return;
  }

  const { full_name, phone_number, kast_wallet_address, land_plots } = result.data;

  const serviceClient = createServiceRoleClient();
  const { data: farmer, error: upsertError } = await serviceClient
    .from("farmers")
    .upsert(
      {
        gmail_id: user.email,
        full_name,
        phone_number,
        kast_wallet_address,
        land_plots,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "gmail_id" }
    )
    .select()
    .single();

  if (upsertError) {
    console.error("Profile upsert error:", upsertError.message);
    res.status(500).json({ error: "Failed to save profile" });
    return;
  }

  res.status(200).json({ farmer });
});

export default router;
