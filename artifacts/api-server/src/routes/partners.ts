import { Router, type IRouter } from "express";
import { notifyPartnerApplication } from "../lib/notifications.js";
import { createApplyLimiter, PartnerApplicationBody } from "../lib/partnerApplication.js";

const router: IRouter = Router();
const allow = createApplyLimiter();

router.post("/partners/apply", async (req, res) => {
  const parsed = PartnerApplicationBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Check the form and try again." });
    return;
  }
  // Bots fill the hidden field; answer as if it worked and drop it.
  if (parsed.data.website) {
    res.json({ ok: true });
    return;
  }
  if (!allow(req.ip ?? "unknown")) {
    res.status(429).json({ error: "Thanks, we already have your application. Try again in an hour if something changed." });
    return;
  }
  const { website: _trap, ...app } = parsed.data;
  const sent = await notifyPartnerApplication(app);
  if (!sent) {
    res.status(502).json({ error: "We couldn't send your application right now. Please try again in a few minutes." });
    return;
  }
  req.log.info({ channel: app.channelUrl }, "Partner application received");
  res.json({ ok: true });
});

export default router;
