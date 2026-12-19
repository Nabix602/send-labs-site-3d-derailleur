// Appelé chaque jour par Vercel (voir vercel.json) pour que la base Supabase gratuite ne se mette pas en pause.
module.exports = async function (req, res) {
  try {
    const url = "https://kjamviuhhdjxjnyamzqr.supabase.co/rest/v1/rpc/hand_catalog";
    const key = "sb_publishable_o81UqIj7a58KVqIeqgHmfg_LrK6pImQ";
    const r = await fetch(url, { method: "POST", headers: { apikey: key, "content-type": "application/json" }, body: "{}" });
    res.status(r.ok ? 200 : 502).json({ ok: r.ok });
  } catch (e) {
    res.status(502).json({ ok: false });
  }
};
