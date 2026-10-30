import express from "express";
import cors from "cors";

const app = express();

app.use(cors({ origin: process.env.CLIENT_ORIGIN || "http://localhost:5173" }));
app.use(express.json());

app.get("/", (req, res) => res.send("PalDo API is running. Try /api/health"));

app.get("/api/health", (req, res) => {
  res.json({ status: "ok", service: "paldo-backend" });
});

export default app;